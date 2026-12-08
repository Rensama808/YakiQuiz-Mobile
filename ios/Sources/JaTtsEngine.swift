import Foundation
import AVFoundation
import CryptoKit
import voicevox_core

/// One synthesized clip: WAV bytes plus the optional karaoke timeline for that clip.
private struct TtsCachedClip {
    let wav: Data
    let timings: String?
}

/// Dedicated serial worker backed by Foundation.Thread with an 8 MB stack.
/// iOS GCD worker threads only provide 512 KB stack, which can overflow during
/// VOICEVOX Core + OpenJTalk + ONNX Runtime neural inference.
private final class HighStackWorker {
    private let cond = NSCondition()
    private var queue: [() -> Void] = []
    private var stopped = false
    private var thread: Thread?

    init(name: String, stackBytes: Int = 8 * 1024 * 1024) {
        let t = Thread { [weak self] in
            self?.runLoop()
        }
        t.name = name
        t.stackSize = stackBytes
        t.qualityOfService = .userInitiated
        self.thread = t
        t.start()
    }

    func async(_ work: @escaping () -> Void) {
        cond.lock()
        if !stopped {
            queue.append(work)
            cond.signal()
        }
        cond.unlock()
    }

    func stop() {
        cond.lock()
        stopped = true
        queue.removeAll()
        cond.broadcast()
        cond.unlock()
    }

    private func runLoop() {
        while true {
            var task: (() -> Void)?
            cond.lock()
            while queue.isEmpty && !stopped {
                cond.wait()
            }
            if stopped {
                cond.unlock()
                return
            }
            task = queue.removeFirst()
            cond.unlock()

            autoreleasepool {
                task?()
            }
        }
    }
}

/// Offline Japanese TTS Engine powered by VOICEVOX Core 0.17.1.
///
/// The app ships two VOICEVOX voice models in one synthesizer:
/// - n0.vvm (VOICEVOX Nemo; styles 10000...10008, default 10005 = 女声1 ノーマル)
/// - 0.vvm (the curated 四国めたん / 春日部つむぎ / 雨晴はう / ずんだもん styles)
///
/// Loading both models into the same synthesizer makes style changes a true hot-swap:
/// the next utterance simply passes a different style id to the core C API. The engine
/// also supports explicit reading + Tokyo pitch-accent synthesis and applies PCM-level
/// loudness calibration (plus gentle anti-breathy filtering for Nemo) before playback.
final class JaTtsEngine: NSObject, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    static let initWaitMs = 25000

    private let worker = HighStackWorker(name: "com.yakiquiz.voicevox.worker", stackBytes: 8 * 1024 * 1024)
    private let stateLock = NSLock()
    private let playCond = NSCondition()
    private var playFinished = true

    private var ort: OpaquePointer?
    private var openJtalk: OpaquePointer?
    private var synthesizer: OpaquePointer?
    /// Active VOICEVOX style id. The fresh-install default is Nemo 女声1 ノーマル
    /// (10005); any style from either loaded model can be hot-swapped at runtime.
    /// Guarded by `stateLock`.
    private var styleId: VoicevoxStyleId = 10005
    /// Model tags whose VVM files were successfully loaded into `synthesizer`.
    /// Currently "n0" (Nemo) and/or "0" (standard). Guarded by `stateLock`.
    private var loadedModelTags: Set<String> = []

    private var _state: String = "idle"
    private var _ready: Bool = false
    private var _loading: Bool = false

    private var generation: Int = 0
    private var activePlayer: AVAudioPlayer?

    // 64-entry RAM cache for synthesized WAV bytes + timings (worker thread only)
    private var cache: [String: TtsCachedClip] = [:]
    private var cacheOrder: [String] = []
    private let cacheMax = 64

    // Pure-native tuning: every 2+ mora utterance keeps VOICEVOX's unmodified OpenJTalk
    // prosody for authentic Tokyo pitch accent; only an isolated 1-mora utterance keeps
    // onset/pitch protection so a lone kana never collapses into a breathy gasp.

    // Curated 0.vvm styles the bundle ships
    // (2 = 四国めたん ノーマル, 8 = あまあま, 10 = 春日部つむぎ, 0 = 雨晴はう, 3 = ずんだもん).
    private static let standardStyleIds: [Int] = [2, 8, 10, 0, 3]
    // Every Nemo talk style in n0.vvm: 女声1-6 (10005/10007/10004/10003/10008/10006)
    // and 男声1-3 (10001/10000/10002). 10005 is 女声1 ノーマル.
    private static let nemoStyleIds: [Int] = [10005, 10007, 10004, 10003, 10008, 10006, 10001, 10000, 10002]
    private static let curatedStyleIds: [Int] = standardStyleIds + nemoStyleIds
    private static let defaultStyleId = 10005
    private static let voiceStyleDefaultsKey = "yakiquiz.voice_style_id"

    private static func modelTag(for style: Int) -> String {
        return nemoStyleIds.contains(style) ? "n0" : "0"
    }

    // Persistent disk cache (Caches/tts_wav_cache_v7; worker thread only).
    // v7 adds dual-model (0.vvm + n0.vvm) identity, explicit accent keys, anti-breathy
    // Nemo conditioning and PCM RMS calibration. Older clips must never be replayed.
    private let diskCacheFolder = "tts_wav_cache_v7"
    private let diskCacheMaxBytes: Int64 = 24 * 1024 * 1024
    private let diskEvictEveryWrites = 20
    private let diskWavMaxBytes = 8 * 1024 * 1024
    private let diskJsonMaxBytes = 512 * 1024
    private var diskWriteCount = 0

    // iOS system fallback synthesizer (main thread only)
    private let sysSynth = AVSpeechSynthesizer()
    private var sysCallback: ((String, Bool) -> Void)?
    private var sysUtteranceId: String?

    var onStateChanged: (() -> Void)?

    override init() {
        super.init()
        sysSynth.delegate = self
    }

    var isReady: Bool {
        stateLock.lock(); defer { stateLock.unlock() }
        return _ready
    }

    var isLoading: Bool {
        stateLock.lock(); defer { stateLock.unlock() }
        return _loading
    }

    var statusText: String {
        stateLock.lock(); defer { stateLock.unlock() }
        return _state
    }

    var hasSystemJapanese: Bool {
        AVSpeechSynthesisVoice(language: "ja-JP") != nil
    }

    // MARK: - Dual-model offline voice selector (0.vvm + n0.vvm)

    /// The currently active VOICEVOX style id (10005 = Nemo 女声1 ノーマル by default).
    func getVoiceStyle() -> Int {
        stateLock.lock(); defer { stateLock.unlock() }
        return Int(styleId)
    }

    /// Hot-swaps the offline voice between the curated 0.vvm styles
    /// (2 / 8 / 10 / 0 / 3) and every Nemo n0.vvm style (10000...10008).
    /// A successful change stops any active playback, updates `styleId` thread-safely and
    /// persists the choice to UserDefaults; it takes effect on the next utterance. Both
    /// models stay loaded, so no VVM is reopened or reloaded. The disk cache key includes
    /// the model and style id, so each voice keeps its own calibrated WAV cache.
    /// Returns false for an unknown style id or a style whose model failed to load.
    @discardableResult
    func setVoiceStyle(_ newStyleId: Int) -> Bool {
        guard newStyleId >= 0, Self.curatedStyleIds.contains(newStyleId) else { return false }
        let newId = VoicevoxStyleId(newStyleId)
        stateLock.lock()
        if _ready && !loadedModelTags.contains(Self.modelTag(for: newStyleId)) {
            stateLock.unlock()
            return false
        }
        let changed = styleId != newId
        styleId = newId
        stateLock.unlock()
        if changed {
            stop()
            UserDefaults.standard.set(newStyleId, forKey: Self.voiceStyleDefaultsKey)
        }
        return true
    }

    func warmUp() {
        stateLock.lock()
        if _ready || _loading {
            stateLock.unlock()
            return
        }
        _loading = true
        _state = "loading"
        stateLock.unlock()
        onStateChanged?()

        worker.async { [weak self] in
            self?.initializeCore()
        }
    }

    private func initializeCore() {
        configureAudioSession()
        removeLegacyDiskCaches()

        guard let resURL = Bundle.main.resourceURL else {
            markFailed("bundle_missing")
            return
        }
        let ttsDir = resURL.appendingPathComponent("tts", isDirectory: true)
        let standardVvmURL = ttsDir.appendingPathComponent("0.vvm")
        let nemoVvmURL = ttsDir.appendingPathComponent("n0.vvm")
        let dicDir = resolveOpenJtalkDir(ttsDir.appendingPathComponent("open_jtalk_dic", isDirectory: true))
        let fm = FileManager.default
        let hasStandard = fm.fileExists(atPath: standardVvmURL.path)
        let hasNemo = fm.fileExists(atPath: nemoVvmURL.path)

        guard (hasStandard || hasNemo), let dicPath = dicDir?.path else {
            markFailed("assets_missing")
            return
        }

        // 1. Initialize linked ONNX Runtime (iOS uses VOICEVOX_LINK_ONNXRUNTIME -> init_once)
        var ortPtr: OpaquePointer?
        let ortRes = voicevox_onnxruntime_init_once(&ortPtr)
        guard ortRes == VoicevoxResultCode(0), let ortValid = ortPtr else {
            markFailed("ort_init_\(ortRes)")
            return
        }
        self.ort = ortValid

        // 2. OpenJTalk dictionary
        var ojtPtr: OpaquePointer?
        let ojtRes = dicPath.withCString { cPath in
            voicevox_open_jtalk_rc_new(cPath, &ojtPtr)
        }
        guard ojtRes == VoicevoxResultCode(0), let ojtValid = ojtPtr else {
            markFailed("openjtalk_\(ojtRes)")
            return
        }
        self.openJtalk = ojtValid

        // 3. Synthesizer (CPU, 2 threads to stay fast & memory-safe on iOS)
        var initOpts = voicevox_make_default_initialize_options()
        initOpts.acceleration_mode = VoicevoxAccelerationMode(1) // CPU
        initOpts.cpu_num_threads = 2

        var synthPtr: OpaquePointer?
        let synthRes = voicevox_synthesizer_new(ortValid, ojtValid, initOpts, &synthPtr)
        guard synthRes == VoicevoxResultCode(0), let synthValid = synthPtr else {
            markFailed("synth_\(synthRes)")
            return
        }
        self.synthesizer = synthValid

        // 4. Load both VM models into the same synthesizer. Hot-swapping is then only a
        //    style-id change at synthesis time; neither VVM is reopened.
        var loadedTags: Set<String> = []
        if hasNemo && loadVoiceModel(at: nemoVvmURL, into: synthValid) {
            loadedTags.insert("n0")
        }
        if hasStandard && loadVoiceModel(at: standardVvmURL, into: synthValid) {
            loadedTags.insert("0")
        }
        guard !loadedTags.isEmpty else {
            markFailed("vvm_load")
            return
        }

        // 5. Restore the saved voice choice when its model is available, else prefer
        //    10005 (Nemo 女声1 ノーマル) and then 四国めたん ノーマル (style 2).
        let available = Self.collectTalkStyleIds(synthValid)
        guard !available.isEmpty else {
            markFailed("no_styles")
            return
        }
        let resolvedStyle = resolveInitialStyleId(available: available)

        stateLock.lock()
        styleId = resolvedStyle
        loadedModelTags = loadedTags
        _ready = true
        _loading = false
        _state = "ready"
        stateLock.unlock()
        onStateChanged?()
    }

    /// Opens and loads one VVM. `skip` keeps an already-loaded style id intact if the
    /// same model is ever loaded twice. Returns false without failing the whole engine,
    /// so a packaging problem with one model still leaves the other voice usable.
    private func loadVoiceModel(at url: URL, into synth: OpaquePointer) -> Bool {
        var modelPtr: OpaquePointer?
        let openRes = url.path.withCString { cPath in
            voicevox_voice_model_file_open(cPath, &modelPtr)
        }
        guard openRes == VoicevoxResultCode(0), let modelValid = modelPtr else { return false }
        defer { voicevox_voice_model_file_delete(modelValid) }

        var opts = voicevox_make_default_load_voice_model_options()
        opts.on_existing = 2 // VOICEVOX_ON_EXISTING_VOICE_MODEL_ID_SKIP
        return voicevox_synthesizer_load_voice_model(synth, modelValid, opts) == VoicevoxResultCode(0)
    }

    private func resolveOpenJtalkDir(_ base: URL) -> URL? {
        let fm = FileManager.default
        if fm.fileExists(atPath: base.appendingPathComponent("sys.dic").path) {
            return base
        }
        if let children = try? fm.contentsOfDirectory(at: base, includingPropertiesForKeys: nil) {
            for child in children {
                if fm.fileExists(atPath: child.appendingPathComponent("sys.dic").path) {
                    return child
                }
            }
        }
        return nil
    }

    /// Picks the learner-friendly default out of the styles actually loaded.
    /// 10005 (Nemo 女声1 ノーマル) wins when n0.vvm is present; style 2 is the
    /// 0.vvm fallback when Nemo is unavailable, and the first usable style is last.
    private func resolvePreferredStyleId(_ available: [VoicevoxStyleId]) -> VoicevoxStyleId {
        let nemoDefault = VoicevoxStyleId(Self.defaultStyleId)
        if available.contains(nemoDefault) { return nemoDefault }
        let standardDefault = VoicevoxStyleId(2)
        if available.contains(standardDefault) { return standardDefault }
        return available.first ?? nemoDefault
    }

    /// Restores the persisted voice choice when it is a valid talk style in either loaded
    /// model, otherwise falls back to the preferred default (Nemo 10005, then style 2).
    private func resolveInitialStyleId(available: [VoicevoxStyleId]) -> VoicevoxStyleId {
        if let saved = UserDefaults.standard.object(forKey: Self.voiceStyleDefaultsKey) as? Int,
           Self.curatedStyleIds.contains(saved),
           available.contains(where: { Int($0) == saved }) {
            return VoicevoxStyleId(saved)
        }
        return resolvePreferredStyleId(available)
    }

    /// Every talk style id the loaded models report, in metas order.
    private static func collectTalkStyleIds(_ synth: OpaquePointer) -> [VoicevoxStyleId] {
        guard let cJson = voicevox_synthesizer_create_metas_json(synth) else { return [] }
        defer { voicevox_string_free(cJson) }
        let jsonStr = String(cString: cJson)
        guard let data = jsonStr.data(using: .utf8),
              let arr = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else {
            return []
        }
        var ids: [VoicevoxStyleId] = []
        for ch in arr {
            guard let styles = ch["styles"] as? [[String: Any]] else { continue }
            for st in styles {
                guard let idNum = st["id"] as? NSNumber else { continue }
                let type = (st["type"] as? String) ?? "talk"
                guard type == "talk" || type == "streaming_talk" else { continue }
                ids.append(VoicevoxStyleId(idNum.uint32Value))
            }
        }
        return ids
    }

    private func markFailed(_ reason: String) {
        stateLock.lock()
        _ready = false
        _loading = false
        _state = "err:\(reason)"
        stateLock.unlock()
        onStateChanged?()
    }

    private func configureAudioSession() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)
    }

    private func signalPlayFinished() {
        playCond.lock()
        playFinished = true
        playCond.broadcast()
        playCond.unlock()
    }

    func stop() {
        stateLock.lock()
        generation &+= 1
        stateLock.unlock()

        signalPlayFinished()

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.activePlayer?.stop()
            self.activePlayer = nil
            if self.sysSynth.isSpeaking {
                self.sysSynth.stopSpeaking(at: .immediate)
            }
        }
    }

    func speak(text: String, rate: Double, isKana: Bool, id: String,
               accent: Int = -1, reading: String = "",
               onTimings: ((String, String) -> Void)? = nil,
               completion: @escaping (String, Bool) -> Void) {
        let cleaned = JaG2p.cleanJapanese(text)
        let safeReading = reading.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleaned.isEmpty || !safeReading.isEmpty else {
            DispatchQueue.main.async { completion(id, false) }
            return
        }
        let spoken = cleaned.isEmpty ? safeReading : cleaned
        let clampedRate = max(0.5, min(2.0, rate))

        stateLock.lock()
        generation &+= 1
        let myGen = generation
        let ready = _ready
        let loading = _loading
        stateLock.unlock()

        signalPlayFinished()

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.activePlayer?.stop()
            self.activePlayer = nil
            if self.sysSynth.isSpeaking {
                self.sysSynth.stopSpeaking(at: .immediate)
            }
        }

        if !ready && !loading {
            speakSystemFallback(cleaned: spoken, rate: clampedRate, id: id, completion: completion)
            return
        }

        worker.async { [weak self] in
            guard let self else { return }
            guard self.isCurrent(myGen) else {
                DispatchQueue.main.async { completion(id, false) }
                return
            }
            if !self.isReady {
                self.speakSystemFallback(cleaned: spoken, rate: clampedRate, id: id, completion: completion)
                return
            }
            let ok = self.synthesizeAndPlay(cleaned: spoken, rate: clampedRate, isKana: isKana,
                                            accent: accent, reading: safeReading,
                                            id: id, gen: myGen, onTimings: onTimings)
            if !ok && self.isCurrent(myGen) {
                self.speakSystemFallback(cleaned: spoken, rate: clampedRate, id: id, completion: completion)
                return
            }
            DispatchQueue.main.async { completion(id, ok) }
        }
    }

    private func isCurrent(_ gen: Int) -> Bool {
        stateLock.lock(); defer { stateLock.unlock() }
        return generation == gen
    }

    private func synthesizeAndPlay(cleaned: String, rate: Double, isKana: Bool,
                                   accent: Int, reading: String,
                                   id: String, gen: Int,
                                   onTimings: ((String, String) -> Void)?) -> Bool {
        guard let synth = synthesizer else { return false }
        let style = currentStyleId()
        let modelTag = Self.modelTag(for: Int(style))
        stateLock.lock()
        let modelLoaded = _ready && loadedModelTags.contains(modelTag)
        stateLock.unlock()
        guard modelLoaded else { return false }
        let rateBucket = Int((rate * 20.0).rounded())

        // Explicit path: the caller supplied a kana reading and a Tokyo accent nucleus.
        // `toAccentedAquesTalkKana` validates the reading; malformed input simply falls
        // back to the native OpenJTalk path instead of producing a bad utterance.
        if accent >= 0, !reading.isEmpty,
           let accentedKana = JaG2p.toAccentedAquesTalkKana(reading, accent: accent) {
            let key = "A:s\(style):a\(accent):\(rateBucket):\(accentedKana)"
            let diskKey = persistentCacheKey(text: accentedKana, rateBucket: rateBucket,
                                             mode: "a", accent: accent, style: style)
            guard let clip = cachedOrSynth(key: key, diskKey: diskKey, synth: synth,
                                           chunk: accentedKana, kana: accentedKana,
                                           rate: rate, style: style) else {
                return false
            }
            return playWavSync(clip.wav, timings: clip.timings, id: id, gen: gen, onTimings: onTimings)
        }

        // Kana query ONLY for an isolated 1-mora kana the caller flagged as kana. Every
        // 2+ mora word and sentence goes straight to OpenJTalk createAudioQuery(text, style).
        if isKana, let singleKana = JaG2p.toAquesTalkKana(cleaned) {
            let key = "K:s\(style):\(rateBucket):\(singleKana)"
            let diskKey = persistentCacheKey(text: cleaned, rateBucket: rateBucket,
                                             mode: "k", accent: -1, style: style)
            guard let clip = cachedOrSynth(key: key, diskKey: diskKey, synth: synth,
                                           chunk: cleaned, kana: singleKana,
                                           rate: rate, style: style) else {
                return false
            }
            return playWavSync(clip.wav, timings: clip.timings, id: id, gen: gen, onTimings: onTimings)
        }

        let chunks = JaG2p.splitChunks(cleaned, maxChars: 90)
        guard !chunks.isEmpty else { return false }

        for chunk in chunks {
            if !isCurrent(gen) { return false }
            let chunkKana = isKana ? JaG2p.toAquesTalkKana(chunk) : nil
            let mode = chunkKana == nil ? "t" : "k"
            let key = "\(mode.uppercased()):s\(style):\(rateBucket):\(chunk)"
            let diskKey = persistentCacheKey(text: chunk, rateBucket: rateBucket,
                                             mode: mode, accent: -1, style: style)
            guard let clip = cachedOrSynth(key: key, diskKey: diskKey, synth: synth,
                                           chunk: chunk, kana: chunkKana,
                                           rate: rate, style: style) else {
                return false
            }
            if !playWavSync(clip.wav, timings: clip.timings, id: id, gen: gen, onTimings: onTimings) {
                return false
            }
        }
        return isCurrent(gen)
    }

    private func currentStyleId() -> VoicevoxStyleId {
        stateLock.lock(); defer { stateLock.unlock() }
        return styleId
    }

    private func cachedOrSynth(key: String, diskKey: String, synth: OpaquePointer, chunk: String,
                               kana: String?, rate: Double, style: VoicevoxStyleId) -> TtsCachedClip? {
        // 1. RAM cache.
        if let hit = cache[key] { return hit }

        // 2. Persistent disk cache from an earlier app run.
        if let disk = loadDiskClip(diskKey) {
            storeInMemory(key: key, clip: disk)
            return disk
        }

        // 3. Synthesize, then publish to both caches.
        var queryJsonPtr: UnsafeMutablePointer<CChar>?
        let res = {
            if let kana {
                // create_audio_query_from_kana preserves the explicit `'` accent nucleus.
                let kRes = kana.withCString { cKana in
                    voicevox_synthesizer_create_audio_query_from_kana(synth, cKana, style, &queryJsonPtr)
                }
                if kRes == VoicevoxResultCode(0) && queryJsonPtr != nil {
                    return kRes
                }
                queryJsonPtr = nil
            }
            return chunk.withCString { cText in
                voicevox_synthesizer_create_audio_query(synth, cText, style, &queryJsonPtr)
            }
        }()
        guard res == VoicevoxResultCode(0), let rawQueryPtr = queryJsonPtr else { return nil }
        let rawQuery = String(cString: rawQueryPtr)
        voicevox_string_free(rawQueryPtr)

        let tuned = tuneAudioQuery(rawQuery, rate: rate, style: style)
        let tunedQuery = tuned.json

        var synthOpts = voicevox_make_default_synthesis_options()
        synthOpts.enable_interrogative_upspeak = (kana == nil)

        var wavLen: UInt = 0
        var wavPtr: UnsafeMutablePointer<UInt8>?
        let sRes = tunedQuery.withCString { cJson in
            voicevox_synthesizer_synthesis(synth, cJson, style, synthOpts, &wavLen, &wavPtr)
        }
        guard sRes == VoicevoxResultCode(0), let validWav = wavPtr, wavLen > 44 else {
            if let p = wavPtr { voicevox_bytes_free(p) }
            return nil
        }
        let rawWav = Data(bytes: validWav, count: Int(wavLen))
        voicevox_bytes_free(validWav)

        // PCM-level loudness calibration runs for every model; Nemo additionally gets a
        // gentle anti-breathy high-pass / high-shelf-style softening before calibration.
        let wav = Self.calibratePcm(rawWav, antiBreathy: Self.modelTag(for: Int(style)) == "n0")
        let clip = TtsCachedClip(wav: wav, timings: tuned.timings)
        storeInMemory(key: key, clip: clip)
        writeDiskClip(diskKey, clip: clip)
        return clip
    }

    private func storeInMemory(key: String, clip: TtsCachedClip) {
        if cache[key] == nil {
            cacheOrder.append(key)
        }
        cache[key] = clip
        while cacheOrder.count > cacheMax {
            let old = cacheOrder.removeFirst()
            cache.removeValue(forKey: old)
        }
    }

    /// Pure-native prosody tuning with model-aware onset protection.
    ///
    /// The learner's chosen speed is applied faithfully (NEVER capped), together with clean
    /// gentle padding and a fixed 24 kHz mono output format. For every utterance with
    /// `moraCount >= 2` the OpenJTalk prosody (`consonant_length` / `vowel_length` / `pitch` /
    /// `intonationScale`) is left 100% untouched, so VOICEVOX produces the native voice
    /// actor's authentic Tokyo pitch accent — including the explicit `'` accent phrase.
    /// Only an isolated 1-mora utterance keeps onset/pitch protection, preventing a single
    /// kana vowel (あ/い/う/え/お) from collapsing into a clipped Nemo breathy gasp.
    /// Loudness is calibrated on the PCM samples afterwards, so `volumeScale` stays at 1.0.
    private func tuneAudioQuery(_ json: String, rate: Double,
                                style: VoicevoxStyleId) -> (json: String, timings: String?) {
        guard let data = json.data(using: .utf8),
              var obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            return (json, nil)
        }
        let moraCount = Self.countMoras(in: obj)
        let singleMora = moraCount == 1
        let isNemo = Self.modelTag(for: Int(style)) == "n0"

        // Faithful learner speed: never cap or floor the chosen rate.
        obj["speedScale"] = rate
        obj["volumeScale"] = 1.0
        // Clean gentle padding: wider head/tail for an isolated 1-mora kana, natural for 2+.
        obj["prePhonemeLength"] = singleMora ? 0.16 : 0.08
        obj["postPhonemeLength"] = singleMora ? 0.18 : 0.12
        obj["outputSamplingRate"] = 24000
        obj["outputStereo"] = false

        // 2+ mora utterances: return immediately with ZERO prosody mutation — 100% pure
        // unmodified native Japanese voice actor audio.
        if moraCount >= 2 {
            return Self.serializeTunedQuery(obj, fallback: json)
        }

        // Isolated 1-mora onset/pitch protection. Nemo is softer and needs a slightly
        // higher voiced floor than the standard 0.vvm speakers.
        if singleMora, var phrases = obj["accent_phrases"] as? [[String: Any]] {
            let minVowel = isNemo ? 0.30 : 0.28
            let breathyFloor = isNemo ? 5.60 : 5.30
            let voicedPitch = isNemo ? 5.95 : 5.75
            for pi in phrases.indices {
                if var moras = phrases[pi]["moras"] as? [[String: Any]] {
                    for mi in moras.indices {
                        let vLen = (moras[mi]["vowel_length"] as? NSNumber)?.doubleValue ?? 0.0
                        if vLen < minVowel {
                            moras[mi]["vowel_length"] = minVowel
                        }
                        let pitch = (moras[mi]["pitch"] as? NSNumber)?.doubleValue ?? 0.0
                        if pitch < breathyFloor {
                            moras[mi]["pitch"] = voicedPitch
                        }
                    }
                    phrases[pi]["moras"] = moras
                }
            }
            obj["accent_phrases"] = phrases
        }

        return Self.serializeTunedQuery(obj, fallback: json)
    }

    /// Applies model-aware PCM conditioning to the 16-bit mono WAV returned by VOICEVOX.
    ///
    /// Nemo (`n0.vvm`) is noticeably breathier than the standard speakers. A one-pole
    /// high-pass removes sub-85 Hz rumble, a 6.5 kHz low-pass softens hiss, and a small
    /// 180 Hz body lift keeps the voice from sounding thin. The result is then RMS
    /// calibrated against active speech (silence is excluded) to a consistent target with
    /// a peak ceiling, so quiet Nemo utterances and loud standard utterances play back at
    /// the same perceived loudness without clipping. Short de-click fades protect the ends.
    /// Returns the original WAV untouched if its format is not 44-byte-header 16-bit mono.
    private static func calibratePcm(_ wav: Data, antiBreathy: Bool) -> Data {
        guard wav.count >= 44 else { return wav }
        let header = Array(wav.prefix(44))
        guard String(bytes: header[0..<4], encoding: .ascii) == "RIFF",
              String(bytes: header[8..<12], encoding: .ascii) == "WAVE",
              String(bytes: header[12..<16], encoding: .ascii) == "fmt ",
              String(bytes: header[36..<40], encoding: .ascii) == "data" else {
            return wav
        }

        func u16(_ offset: Int) -> Int {
            return Int(header[offset]) | (Int(header[offset + 1]) << 8)
        }
        func u32(_ offset: Int) -> Int {
            return Int(header[offset])
                | (Int(header[offset + 1]) << 8)
                | (Int(header[offset + 2]) << 16)
                | (Int(header[offset + 3]) << 24)
        }

        guard u16(20) == 1,          // PCM
              u16(22) == 1,          // mono
              u16(34) == 16,         // 16-bit samples
              u32(24) > 0,
              u32(40) == wav.count - 44,
              u32(40) % 2 == 0 else { return wav }
        let sampleRate = u32(24)
        let dataLength = u32(40)
        let sampleCount = dataLength / 2
        guard sampleCount > 0 else { return wav }

        var samples = [Double](repeating: 0.0, count: sampleCount)
        wav.withUnsafeBytes { raw in
            for i in 0..<sampleCount {
                let offset = 44 + i * 2
                let bits = UInt16(raw[offset]) | (UInt16(raw[offset + 1]) << 8)
                samples[i] = Double(Int16(bitPattern: bits)) / 32768.0
            }
        }

        if antiBreathy {
            let sr = Double(sampleRate)
            let dt = 1.0 / sr
            let hpRC = 1.0 / (2.0 * Double.pi * 85.0)
            let hpAlpha = hpRC / (hpRC + dt)
            let lpRC = 1.0 / (2.0 * Double.pi * 6500.0)
            let lpAlpha = dt / (lpRC + dt)
            let bodyRC = 1.0 / (2.0 * Double.pi * 180.0)
            let bodyAlpha = dt / (bodyRC + dt)
            var hpPrevInput = 0.0
            var hpPrevOutput = 0.0
            var lpOutput = 0.0
            var bodyOutput = 0.0
            for i in samples.indices {
                let input = samples[i]
                let highPassed = hpAlpha * (hpPrevOutput + input - hpPrevInput)
                hpPrevInput = input
                hpPrevOutput = highPassed
                lpOutput += lpAlpha * (highPassed - lpOutput)
                bodyOutput += bodyAlpha * (highPassed - bodyOutput)
                samples[i] = lpOutput * 0.78 + highPassed * 0.22 + bodyOutput * 0.10
            }
        }

        // Exclude pauses from the loudness measurement so trailing silence cannot make
        // a quiet utterance look artificially loud.
        let silenceFloor = 0.0025
        var sumSquares = 0.0
        var activeSamples = 0
        var peak = 0.0
        for sample in samples {
            let magnitude = abs(sample)
            if magnitude > peak { peak = magnitude }
            if magnitude > silenceFloor {
                sumSquares += sample * sample
                activeSamples += 1
            }
        }
        guard activeSamples > 0, peak > 0.0001 else { return wav }
        let rms = sqrt(sumSquares / Double(activeSamples))
        guard rms.isFinite, rms > 0.0001 else { return wav }

        var gain = 0.14 / rms
        gain = min(1.8, max(0.5, gain))
        gain = min(gain, 0.96 / peak)
        guard gain.isFinite, gain > 0 else { return wav }

        let fadeCount = min(96, samples.count / 8)
        if fadeCount > 0 {
            for i in 0..<fadeCount {
                let factor = Double(i) / Double(fadeCount)
                samples[i] *= factor
                samples[samples.count - 1 - i] *= factor
            }
        }

        var output = Data(wav.prefix(44))
        output.reserveCapacity(44 + sampleCount * 2)
        for sample in samples {
            let scaled = (sample * gain * 32767.0).rounded()
            let clamped: Int
            if scaled > 32767.0 {
                clamped = 32767
            } else if scaled < -32768.0 {
                clamped = -32768
            } else {
                clamped = Int(scaled)
            }
            let bits = UInt16(bitPattern: Int16(clamped))
            output.append(UInt8(bits & 0xFF))
            output.append(UInt8(bits >> 8))
        }
        return output
    }

    /// Total mora count across every accent phrase of an AudioQuery dictionary.
    private static func countMoras(in obj: [String: Any]) -> Int {
        guard let phrases = obj["accent_phrases"] as? [[String: Any]] else { return 0 }
        var count = 0
        for phrase in phrases {
            if let moras = phrase["moras"] as? [[String: Any]] {
                count += moras.count
            }
        }
        return count
    }

    /// Serializes the tuned query and extracts karaoke timings from the very same values,
    /// so the timeline always matches the audio being synthesized.
    private static func serializeTunedQuery(_ obj: [String: Any], fallback: String) -> (json: String, timings: String?) {
        let timings = extractTimings(from: obj)
        guard let out = try? JSONSerialization.data(withJSONObject: obj),
              let str = String(data: out, encoding: .utf8) else {
            return (fallback, nil)
        }
        return (str, timings)
    }

    /// Extracts `[{"t","s","e"}, …]` from a tuned AudioQuery dictionary. Never throws.
    private static func extractTimings(from obj: [String: Any]) -> String? {
        guard let phrases = obj["accent_phrases"] as? [[String: Any]] else { return nil }
        let rawScale = (obj["speedScale"] as? NSNumber)?.doubleValue ?? 1.0
        let scale = (rawScale.isFinite && rawScale > 0) ? rawScale : 1.0
        let rawPre = (obj["prePhonemeLength"] as? NSNumber)?.doubleValue ?? 0.0
        let pre = (rawPre.isFinite && rawPre > 0) ? min(rawPre, 60.0) : 0.0
        var cursorMs = (pre / scale) * 1000.0
        var entries: [[String: Any]] = []

        for phrase in phrases {
            guard let moras = phrase["moras"] as? [[String: Any]] else { continue }
            for mora in moras {
                let text = (mora["text"] as? String) ?? ""
                let rawConsonant = (mora["consonant_length"] as? NSNumber)?.doubleValue ?? 0.0
                let rawVowel = (mora["vowel_length"] as? NSNumber)?.doubleValue ?? 0.0
                let consonant = (rawConsonant.isFinite && rawConsonant > 0) ? rawConsonant : 0.0
                let vowel = (rawVowel.isFinite && rawVowel > 0) ? rawVowel : 0.0
                let durationMs = ((consonant + vowel) / scale) * 1000.0
                let safeDuration = durationMs.isFinite ? max(0.0, durationMs) : 0.0
                entries.append([
                    "t": text,
                    "s": timingMilliseconds(cursorMs),
                    "e": timingMilliseconds(cursorMs + safeDuration)
                ])
                cursorMs += safeDuration
            }
            if let pause = phrase["pause_mora"] as? [String: Any] {
                let rawPause = (pause["vowel_length"] as? NSNumber)?.doubleValue ?? 0.0
                if rawPause.isFinite && rawPause > 0 {
                    cursorMs += (rawPause / scale) * 1000.0
                }
            }
        }

        guard !entries.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: entries, options: []),
              let json = String(data: data, encoding: .utf8) else {
            return nil
        }
        return json
    }

    private static func timingMilliseconds(_ value: Double) -> Int {
        guard value.isFinite else { return 0 }
        let clamped = max(0.0, min(value, 86_400_000.0))
        return Int(clamped.rounded())
    }

    // MARK: - Persistent WAV + timings cache

    /// Deletes WAV caches written by older builds, whose voice model and tuning differ.
    private func removeLegacyDiskCaches() {
        let fm = FileManager.default
        guard let base = fm.urls(for: .cachesDirectory, in: .userDomainMask).first else { return }
        // v3 split Japanese long vowels (sei -> "se - i", ou -> "o - u"); v4/v5 hijacked
        // 2-3 mora bare-vowel words into forced-accent kana queries and mutated short-word
        // prosody; v6 lacked model identity and PCM calibration. v7 regenerates them all.
        for legacy in ["tts_wav_cache_v1", "tts_wav_cache_v2", "tts_wav_cache_v3",
                       "tts_wav_cache_v4", "tts_wav_cache_v5", "tts_wav_cache_v6"] {
            let dir = base.appendingPathComponent(legacy, isDirectory: true)
            guard fm.fileExists(atPath: dir.path) else { continue }
            try? fm.removeItem(at: dir)
        }
    }

    private var diskCacheDirectory: URL? {
        let fm = FileManager.default
        guard let base = fm.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        let dir = base.appendingPathComponent(diskCacheFolder, isDirectory: true)
        if !fm.fileExists(atPath: dir.path) {
            do {
                try fm.createDirectory(at: dir, withIntermediateDirectories: true, attributes: nil)
            } catch {
                return nil
            }
        }
        return dir
    }

    /// SHA-256 of every synthesis input that can change the audio: text/reading, rate,
/// query mode, explicit accent nucleus, style id and source model (0 / n0).
    private func persistentCacheKey(text: String, rateBucket: Int, mode: String,
                                    accent: Int, style: VoicevoxStyleId) -> String {
        let raw = text + "|" + String(rateBucket) + "|" + mode
            + "|a" + String(accent)
            + "|s" + String(style)
            + "|m" + Self.modelTag(for: Int(style))
        let digest = SHA256.hash(data: Data(raw.utf8))
        return digest.map { byte -> String in
            let hex = String(byte, radix: 16)
            return hex.count == 1 ? "0" + hex : hex
        }.joined()
    }

    private func loadDiskClip(_ key: String) -> TtsCachedClip? {
        guard let dir = diskCacheDirectory else { return nil }
        let fm = FileManager.default
        let wavURL = dir.appendingPathComponent(key + ".wav")
        guard let wav = try? Data(contentsOf: wavURL),
              wav.count > 44, wav.count <= diskWavMaxBytes,
              wav.starts(with: Data("RIFF".utf8)) else {
            return nil
        }

        var timings: String?
        let jsonURL = dir.appendingPathComponent(key + ".json")
        if let jsonData = try? Data(contentsOf: jsonURL),
           jsonData.count > 2, jsonData.count <= diskJsonMaxBytes,
           let text = String(data: jsonData, encoding: .utf8) {
            let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.hasPrefix("[") && trimmed.hasSuffix("]") {
                timings = trimmed
            }
        }

        // LRU: a read refreshes the modification date used by eviction.
        let now = Date()
        try? fm.setAttributes([.modificationDate: now], ofItemAtPath: wavURL.path)
        if timings != nil {
            try? fm.setAttributes([.modificationDate: now], ofItemAtPath: jsonURL.path)
        }
        return TtsCachedClip(wav: wav, timings: timings)
    }

    private func writeDiskClip(_ key: String, clip: TtsCachedClip) {
        guard let dir = diskCacheDirectory else { return }
        let wavURL = dir.appendingPathComponent(key + ".wav")
        let jsonURL = dir.appendingPathComponent(key + ".json")
        do {
            // Data.write(options: .atomic) writes a sibling temporary file and renames it.
            try clip.wav.write(to: wavURL, options: .atomic)
            if let timings = clip.timings, !timings.isEmpty,
               timings.utf8.count <= diskJsonMaxBytes {
                try Data(timings.utf8).write(to: jsonURL, options: .atomic)
            } else {
                try? FileManager.default.removeItem(at: jsonURL)
            }
            diskWriteCount += 1
            if diskWriteCount % diskEvictEveryWrites == 0 {
                evictDiskCacheIfNeeded(in: dir)
            }
        } catch {
            // The disk cache is an optimisation only; synthesis remains authoritative.
        }
    }

    /// Evicts least-recently-used WAV/JSON pairs until the folder is back under 24 MB.
    private func evictDiskCacheIfNeeded(in dir: URL) {
        let fm = FileManager.default
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey, .isRegularFileKey]
        guard let files = try? fm.contentsOfDirectory(at: dir,
                                                      includingPropertiesForKeys: Array(keys),
                                                      options: [.skipsHiddenFiles]) else {
            return
        }
        var entries: [(url: URL, bytes: Int64, modified: Date)] = []
        var total: Int64 = 0
        for file in files {
            let ext = file.pathExtension.lowercased()
            guard ext == "wav" || ext == "json" else { continue }
            guard let values = try? file.resourceValues(forKeys: keys),
                  values.isRegularFile == true else { continue }
            let bytes = Int64(values.fileSize ?? 0)
            total += bytes
            entries.append((url: file, bytes: bytes, modified: values.contentModificationDate ?? .distantPast))
        }
        guard total > diskCacheMaxBytes else { return }
        entries.sort { $0.modified < $1.modified }
        for entry in entries {
            if total <= diskCacheMaxBytes { break }
            if (try? fm.removeItem(at: entry.url)) != nil {
                total -= entry.bytes
            }
        }
    }

    /// Starts AVAudioPlayer on the Main RunLoop and waits safely via NSCondition (zero DispatchSemaphore traps).
    private func playWavSync(_ wav: Data, timings: String?, id: String, gen: Int,
                             onTimings: ((String, String) -> Void)?) -> Bool {
        guard isCurrent(gen) else { return false }

        playCond.lock()
        playFinished = false
        playCond.unlock()

        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            guard self.isCurrent(gen) else {
                self.signalPlayFinished()
                return
            }
            self.configureAudioSession()
            do {
                let player = try AVAudioPlayer(data: wav)
                player.delegate = self
                self.activePlayer = player
                player.prepareToPlay()
                if !player.play() {
                    self.activePlayer = nil
                    self.signalPlayFinished()
                } else if let timings, let onTimings {
                    // Already on the main thread, immediately after play() starts.
                    onTimings(id, timings)
                }
            } catch {
                self.activePlayer = nil
                self.signalPlayFinished()
            }
        }

        let deadline = Date().addingTimeInterval(60.0)
        playCond.lock()
        while !playFinished && isCurrent(gen) {
            if !playCond.wait(until: deadline) {
                break
            }
        }
        playCond.unlock()
        return isCurrent(gen)
    }

    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        if activePlayer === player {
            activePlayer = nil
        }
        signalPlayFinished()
    }

    func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        audioPlayerDidFinishPlaying(player, successfully: false)
    }

    // MARK: - iOS AVSpeechSynthesizer Fallback
    private func speakSystemFallback(cleaned: String, rate: Double, id: String, completion: @escaping (String, Bool) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.configureAudioSession()
            self.sysCallback = completion
            self.sysUtteranceId = id
            let utt = AVSpeechUtterance(string: cleaned)
            let jaVoices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.lowercased().hasPrefix("ja") }
            let femaleJa = jaVoices.first(where: { $0.name.contains("Kyoko") || $0.name.contains("O-Ren") })
                ?? jaVoices.first(where: { !$0.name.contains("Hattori") && !$0.name.contains("Otoya") })
                ?? AVSpeechSynthesisVoice(language: "ja-JP")
            utt.voice = femaleJa
            let mapped = Float(AVSpeechUtteranceDefaultSpeechRate) * Float(rate)
            utt.rate = max(AVSpeechUtteranceMinimumSpeechRate, min(AVSpeechUtteranceMaximumSpeechRate, mapped))
            self.sysSynth.speak(utt)
        }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        let cb = sysCallback
        let id = sysUtteranceId
        sysCallback = nil
        sysUtteranceId = nil
        if let id { cb?(id, true) }
    }

    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        let cb = sysCallback
        let id = sysUtteranceId
        sysCallback = nil
        sysUtteranceId = nil
        if let id { cb?(id, false) }
    }

    deinit {
        stop()
        worker.stop()
        if let s = synthesizer { voicevox_synthesizer_delete(s) }
        if let o = openJtalk { voicevox_open_jtalk_rc_delete(o) }
    }
}
