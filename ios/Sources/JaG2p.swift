import Foundation

/// Japanese text preparation for VOICEVOX Core (1:1 port of Android JaG2p.java, nil-safe).
enum JaG2p {
    private static let speakerPrefix = try? NSRegularExpression(
        pattern: #"(?:^|(?<=[\n。？！]))[\s　]*(?:[A-Za-zＡ-Ｚａ-ｚ][0-9０-９]?|男|女|店員|客|先生|学生|母|父|子|田中|山田|佐藤|鈴木|木村|高橋|渡辺|小林|吉田|山本|中村|会話)[\s　]*(?:[:：]|(?=[「『]))"#
    )
    private static let blankPattern = try? NSRegularExpression(
        pattern: #"(?:[（(][\s　_＿★☆＊*・\-－]*[）)]|\[[\s　_＿★☆＊*]*\]|[＿_]{2,}|[★☆]+|＿)"#
    )
    private static let bracketsPattern = try? NSRegularExpression(
        pattern: #"[「」『』【】〔〕《》〈〉（）()\[\]｛｝{}“”"']"#
    )
    private static let spaceRun = try? NSRegularExpression(pattern: #"[ \t\x{3000}]+"#)
    private static let multiPause = try? NSRegularExpression(pattern: #"、{2,}"#)
    private static let pauseBeforePunct = try? NSRegularExpression(pattern: #"、+([。？！])"#)
    private static let strayPauseAfterBreak = try? NSRegularExpression(pattern: #"\n、+"#)
    private static let leadingPause = try? NSRegularExpression(pattern: #"^[、\s]+"#)
    private static let trailingPause = try? NSRegularExpression(pattern: #"[、\s]+$"#)

    /// Parenthetical furigana: 学生(がくせい) must speak がくせい ONCE, never 学生がくせい.
    /// Applied BEFORE brackets are stripped so the reading inside the parens survives.
    private static let furiganaPattern = try? NSRegularExpression(
        pattern: #"([\x{4E00}-\x{9FFF}\x{3005}\x{30F5}\x{30F6}]+)[(（]([\x{3041}-\x{3096}\x{30A1}-\x{30FA}\x{30FC}]+)[)）]"#
    )
    /// Spaces between two Japanese characters are a word boundary the learner typed, not a
    /// pause: join them with "" (わたしは がくせいです -> わたしはがくせいです) so OpenJTalk
    /// keeps authentic は→wa / へ→e particles and smooth Tokyo pitch accent. The lookahead
    /// leaves the right-hand character unconsumed so chained spaces (私 は 学生 です) all join.
    private static let jpSpaceJoin = try? NSRegularExpression(
        pattern: #"([\x{3041}-\x{3096}\x{30A1}-\x{30FA}\x{30FC}\x{4E00}-\x{9FFF}\x{3005}\x{30F5}\x{30F6}])[ \t\x{3000}]+(?=[\x{3041}-\x{3096}\x{30A1}-\x{30FA}\x{30FC}\x{4E00}-\x{9FFF}\x{3005}\x{30F5}\x{30F6}])"#
    )

    private static let smallKana: Set<Character> = Set("ァィゥェォャュョヮヵヶ")

    /// Standard textbook readings for ONLY genuinely ambiguous isolated homographs whose
    /// kanji OpenJTalk might otherwise voice with a non-learner default (日本→にっぽん,
    /// 明日→あす, 何→なん, …). Unambiguous words (学生 / 先生 / 大丈夫 / 一番 / 皆さん /
    /// 何時 / 何人 / お母さん / お父さん / お兄さん / お姉さん / 弟 / 妹) are deliberately
    /// NOT remapped, so OpenJTalk reads their natural kanji with exact Tokyo pitch accent.
    /// Only an exact, fully-cleaned utterance is remapped; sentences are left untouched.
    private static let learnerReadings: [String: String] = [
        "私": "わたし", "日本": "にほん", "今日": "きょう", "明日": "あした", "昨日": "きのう",
        "一人": "ひとり", "二人": "ふたり", "大人": "おとな", "上手": "じょうず", "下手": "へた",
        "方": "かた", "何": "なに"
    ]

    static func cleanJapanese(_ raw: String?) -> String {
        guard let raw, !raw.isEmpty else { return "" }
        var s = raw.precomposedStringWithCompatibilityMapping
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        s = replace(speakerPrefix, in: s, with: " ")
        s = replace(blankPattern, in: s, with: "、")
        // Convert 学生(がくせい) -> がくせい before the brackets are stripped, so the reading
        // is spoken once instead of the kanji being read followed by the furigana.
        s = replace(furiganaPattern, in: s, with: "$2")
        s = replace(bracketsPattern, in: s, with: " ")
        s = s
            .replacingOccurrences(of: "?", with: "？")
            .replacingOccurrences(of: "!", with: "！")
            .replacingOccurrences(of: ",", with: "、")
            .replacingOccurrences(of: "，", with: "、")
            .replacingOccurrences(of: "．", with: "。")
            .replacingOccurrences(of: "…", with: "、")
            .replacingOccurrences(of: "・", with: "、")

        // Join spaces between Japanese characters first; only the remaining (non-Japanese)
        // whitespace becomes a short pause. Ordinary word spaces never become artificial 、.
        s = replace(jpSpaceJoin, in: s, with: "$1")
        s = replace(spaceRun, in: s, with: "、")
        s = replace(multiPause, in: s, with: "、")
        s = replace(pauseBeforePunct, in: s, with: "$1")
        s = replace(strayPauseAfterBreak, in: s, with: "\n")
        s = replace(leadingPause, in: s, with: "")
        s = replace(trailingPause, in: s, with: "")
        let trimmed = s.trimmingCharacters(in: .whitespacesAndNewlines)
        return learnerReadings[trimmed] ?? trimmed
    }

    static func splitChunks(_ text: String, maxChars: Int = 90) -> [String] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return [] }
        let limit = max(16, maxChars)

        var sentences: [String] = []
        var cur = ""
        for ch in trimmed {
            if ch == "\n" {
                let piece = cur.trimmingCharacters(in: .whitespacesAndNewlines)
                if !piece.isEmpty { sentences.append(piece) }
                cur = ""
                continue
            }
            cur.append(ch)
            if ch == "。" || ch == "？" || ch == "！" {
                let piece = cur.trimmingCharacters(in: .whitespacesAndNewlines)
                if !piece.isEmpty { sentences.append(piece) }
                cur = ""
            }
        }
        let rem = cur.trimmingCharacters(in: .whitespacesAndNewlines)
        if !rem.isEmpty { sentences.append(rem) }

        var out: [String] = []
        for s in sentences {
            if s.count <= limit {
                out.append(s)
            } else {
                appendSubChunks(s, limit: limit, into: &out)
            }
        }
        return out
    }

    private static func appendSubChunks(_ s: String, limit: Int, into out: inout [String]) {
        let clauses = s.split(separator: "、", omittingEmptySubsequences: true).map { String($0) }
        var buf = ""
        for (idx, clause) in clauses.enumerated() {
            let part = idx < clauses.count - 1 ? clause + "、" : clause
            if buf.count + part.count <= limit {
                buf += part
            } else {
                if !buf.isEmpty {
                    out.append(buf)
                    buf = ""
                }
                if part.count <= limit {
                    buf = part
                } else {
                    var start = part.startIndex
                    while start < part.endIndex {
                        let end = part.index(start, offsetBy: limit, limitedBy: part.endIndex) ?? part.endIndex
                        out.append(String(part[start..<end]))
                        start = end
                    }
                }
            }
        }
        if !buf.isEmpty { out.append(buf) }
    }

    /// Converts ONLY a single isolated 1-mora kana — one character, a 2-char yōon such as
    /// きゃ / ファ, or a special single mora — into VOICEVOX AquesTalk kana with explicit
    /// accent `'`. Every 2+ mora word (あお / あう / あおい / いえ / うえ / いいえ) returns
    /// nil so OpenJTalk `createAudioQuery` renders it with authentic native Tokyo pitch accent.
    static func toAquesTalkKana(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty else { return nil }

        var kata = ""
        for scalar in s.unicodeScalars {
            let v = scalar.value
            if v >= 0x3041 && v <= 0x3096 {
                if let k = UnicodeScalar(v + 0x60) { kata.unicodeScalars.append(k) }
            } else if v >= 0x30A1 && v <= 0x30F6 {
                kata.unicodeScalars.append(scalar)
            } else {
                return nil
            }
        }

        switch kata {
        case "ヲ": return "オ'"
        case "ッ": return "ツ'"
        case "ン": return "ン'"
        case "ヰ": return "イ'"
        case "ヱ": return "エ'"
        case "ァ": return "ア'"
        case "ィ": return "イ'"
        case "ゥ": return "ウ'"
        case "ェ": return "エ'"
        case "ォ": return "オ'"
        case "ャ": return "ヤ'"
        case "ュ": return "ユ'"
        case "ョ": return "ヨ'"
        case "ヮ": return "ワ'"
        default: break
        }

        let chars = Array(kata)
        if chars.count == 1 {
            return kata + "'"
        }
        if chars.count == 2 && !smallKana.contains(chars[0]) && smallKana.contains(chars[1]) {
            return kata + "'"
        }
        // 2+ mora words (あお / あう / あおい / いえ / うえ / いいえ) are NEVER hijacked into
        // forced-accent AquesTalk strings: they fall through to OpenJTalk createAudioQuery
        // for 100% authentic native Tokyo pitch accent.
        return nil
    }

    /// Builds an explicit-accent AquesTalk kana string from a caller-supplied reading.
    ///
    /// `accent` is the 1-indexed accent nucleus (the mora after which the Tokyo pitch
    /// drops). VOICEVOX writes that downstep as `'` immediately after the nucleus:
    /// 京都 (きょうと, accent 1) -> `キョ'ウト`. `accent == 0` means heiban (no
    /// downstep) and, like an out-of-range positive nucleus, is encoded with the
    /// phrase-final `'`. A negative accent means "no explicit accent" and returns nil
    /// so the caller keeps OpenJTalk's native prosody.
    ///
    /// Only kana readings are accepted: NFKC, hiragana -> katakana, ヲ -> オ,
    /// whitespace/`・` stripped, and every remaining scalar must be katakana or `ー`.
    static func toAccentedAquesTalkKana(_ reading: String, accent: Int) -> String? {
        guard accent >= 0 else { return nil }
        let normalized = reading.precomposedStringWithCompatibilityMapping
        guard !normalized.isEmpty else { return nil }

        var kata = ""
        for scalar in normalized.unicodeScalars {
            if CharacterSet.whitespacesAndNewlines.contains(scalar) || scalar == "・" {
                continue
            }
            let v = scalar.value
            if v >= 0x3041 && v <= 0x3096 {
                if let k = UnicodeScalar(v + 0x60) {
                    kata.unicodeScalars.append(k)
                } else {
                    return nil
                }
            } else if (v >= 0x30A1 && v <= 0x30FA) || v == 0x30FC {
                kata.unicodeScalars.append(scalar)
            } else {
                return nil
            }
        }
        guard !kata.isEmpty else { return nil }
        kata = kata.replacingOccurrences(of: "ヲ", with: "オ")

        // A mora is one base katakana (including ッ / ン / ー) plus any trailing small
        // combining kana (ァィゥェォャュョヮ). This keeps キャ / シュ / ティ / ファ as
        // single moras while counting long-vowel ー as its own mora (matching Android).
        let smallKana: Set<Character> = Set("ァィゥェォャュョヮ")
        var moras: [String] = []
        for ch in kata {
            if smallKana.contains(ch) && !moras.isEmpty {
                moras[moras.count - 1].append(ch)
            } else {
                moras.append(String(ch))
            }
        }
        guard !moras.isEmpty else { return nil }

        if accent >= 1 && accent < moras.count {
            var out = ""
            for (idx, mora) in moras.enumerated() {
                out += mora
                if idx + 1 == accent { out += "'" }
            }
            return out
        }
        return kata + "'"
    }

    /// Always false: 2+ mora bare-vowel words (あお / あう / あおい / いえ / うえ / いいえ)
    /// are never routed through the forced-accent kana query. They ALL use OpenJTalk
    /// `createAudioQuery` for authentic native Tokyo pitch accent. Signature kept for parity.
    static func isVowelRun(_ raw: String?) -> Bool {
        return false
    }

    private static func replace(_ regex: NSRegularExpression?, in text: String, with template: String) -> String {
        guard let regex else { return text }
        let range = NSRange(text.startIndex..<text.endIndex, in: text)
        return regex.stringByReplacingMatches(in: text, options: [], range: range, withTemplate: template)
    }
}
