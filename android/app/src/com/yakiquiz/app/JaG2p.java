package com.yakiquiz.app;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Japanese text preparation for the bundled VOICEVOX Core 0.17.1 engine.
 *
 * <p>OpenJTalk already reads kanji, particles and digits correctly, so this class only
 * removes what a voice should not say out loud: dialogue speaker labels, stage brackets,
 * quiz blanks and stray symbols. Kanji, kana, {@code ー}, {@code 々}, {@code ヶ},
 * {@code ヵ} and Japanese punctuation are preserved so normal sentences keep their
 * natural reading and prosody.
 *
 * <p>Single kana (the 五十音 table and the writing practice) are converted to the
 * AquesTalk-like notation accepted by
 * {@code Synthesizer#createAudioQueryFromKana(String, int)}. Every returned syllable
 * carries an explicit accent nucleus ({@code '}) so one isolated kana is not flattened
 * into a whispered monotone.
 *
 * <p>Keeping an isolated kana on the kana query also matters for articulation: it is the
 * only path that gives {@code JaTtsEngine} a {@code Mora} whose {@code consonant} and
 * {@code consonantLength} can be inspected and stretched, so き keeps a real /k/ instead
 * of reaching the phone speaker as a bare い. A kana that fell through to the OpenJTalk
 * text path has no such mora.
 *
 * <p>Every word of two or more morae (あお / あう / いえ / うえ / あおい / がくせい) and
 * every sentence returns {@code null} here and goes straight to OpenJTalk
 * {@code createAudioQuery(text, style)}. Forcing an accent nucleus onto mora 1 of a
 * bare-vowel word was phonologically wrong for Tokyo Japanese: 青い is L-H-L
 * (あ・お＼・い), 家 is L-H (い・え＼) and 上 is L-H (う・え＼). OpenJTalk's dictionary
 * already carries those authentic Tokyo contours, so the kana query is reserved for
 * single isolated 1-mora kana only.
 */
public final class JaG2p {

    /**
     * Dialogue label right before a quote or a colon: {@code A「…」}, {@code B: …},
     * {@code 男：「…」}, {@code 田中「…」}. Only a short ASCII name or one of the common
     * speaker words is removed, so ordinary prose such as {@code 彼は「…」と言った} is
     * left untouched.
     */
    private static final Pattern SPEAKER = Pattern.compile(
            "(?m)(?:^|(?<=[ \\t\\u3000。！？」』]))(?:"
            + "[A-Za-z0-9]{1,3}"
            + "|男|女|男性|女性|男子|女子|先生|学生|店員|店長|客|お客さん|友人|母|父|兄|姉|弟|妹"
            + "|田中|佐藤|鈴木|高橋|山田|伊藤|渡辺|中村|小林|加藤|吉田|山本|木村|清水|太郎|花子"
            + ")(?:[ \\t\\u3000]*:[ \\t\\u3000]*|[ \\t\\u3000]*(?=[「『]))");

    /**
     * Quiz blanks and answer markers: {@code （　）}, {@code ( )}, {@code [_]},
     * {@code [★]}, {@code ___}, {@code ★}. NFKC turns {@code （　）} into {@code ( )}
     * and {@code ＿} into {@code _}, so the ASCII forms are what actually match.
     */
    private static final Pattern BLANK = Pattern.compile(
            "\\([ \\t\\u3000]*\\)"
            + "|\\[[ \\t\\u3000]*(?:_+|★|☆|\\?)?[ \\t\\u3000]*\\]"
            + "|_+|★+|☆+");

    /**
     * Whitespace directly between two Japanese characters (hiragana, katakana, kanji,
     * {@code ー}, {@code 々}, {@code ヶ}, {@code ヵ}). Learner texts space out words
     * (わたしは がくせいです) and even particles (私 は / 学校 へ); joining these spaces
     * restores the authentic OpenJTalk parse, so は is read as the particle "wa" and
     * へ as "e" with natural Tokyo pitch accent, instead of being chopped by fake commas.
     */
    private static final Pattern JP_INNER_SPACE = Pattern.compile(
            "(?<=[\\u3041-\\u3096\\u30A1-\\u30FA\\u30FC\\u4E00-\\u9FFF\\u3005\\u30F5\\u30F6])[ \\t\\u3000]+(?=[\\u3041-\\u3096\\u30A1-\\u30FA\\u30FC\\u4E00-\\u9FFF\\u3005\\u30F5\\u30F6])");
    private static final Pattern SPACE_RUN = Pattern.compile("[ \\t\\u3000]+");
    /** Formatting whitespace hugging Japanese punctuation carries no prosody; drop it. */
    private static final Pattern SPACE_NEXT_TO_JP_PUNCT = Pattern.compile(
            "[ \\t\\u3000]+(?=[。、！？])|(?<=[。、！？])[ \\t\\u3000]+");
    private static final Pattern PAUSE_RUN = Pattern.compile("[、，,]{2,}");
    private static final Pattern PAUSE_BEFORE_PUNCT = Pattern.compile("[、，,][ \\t]*([。！？.!?])");
    private static final Pattern STRAY_PAUSE_AFTER_NEWLINE = Pattern.compile("\\n[、，,]+");
    private static final Pattern STRAY_PAUSE_BEFORE_NEWLINE = Pattern.compile("[、，,]+\\n");
    private static final Pattern CONTROL = Pattern.compile("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]");
    private static final Pattern SYMBOL_PAUSE = Pattern.compile("[…‥・･]+");
    private static final Pattern TILDE = Pattern.compile("[~〜〰]");
    /**
     * Parenthetical furigana: {@code 学生(がくせい)} keeps ONLY the author's exact kana
     * reading. Must run before {@link #BRACKETS}, which would otherwise strip the parens
     * and leave {@code 学生がくせい} — the word spoken twice.
     */
    private static final Pattern KANJI_FURIGANA = Pattern.compile(
            "([\\u4E00-\\u9FFF\\u3005\\u30F5\\u30F6]+)[(（]([\\u3041-\\u3096\\u30A1-\\u30FA\\u30FC]+)[)）]");
    /**
     * Explanatory notes in round brackets whose content carries no kana at all (Latin,
     * Chinese punctuation, kanji-only glosses): {@code 漢字（中国語：汉字）} or
     * {@code 東京（Tokyo）}. Removed whole so only kana readings survive.
     */
    private static final Pattern NON_KANA_NOTE = Pattern.compile(
            "[(（][^\\u3041-\\u3096\\u30A1-\\u30FA\\u30FC)）]*[)）]");
    private static final Pattern BRACKETS = Pattern.compile("[「」『』【】〈〉《》\\[\\](){}]");
    private static final Pattern LEADING_PAUSE = Pattern.compile("^[、。.,，\\s]+");
    private static final Pattern TRAILING_PAUSE = Pattern.compile("[、，,]+$");

    /** AquesTalk-like notation for kana whose plain form is ambiguous or unvoiced. */
    private static final Map<String, String> SPECIAL_MORA = new HashMap<>();

    static {
        SPECIAL_MORA.put("ヲ", "オ'");   // modern pronunciation is "o"
        SPECIAL_MORA.put("ヰ", "イ'");
        SPECIAL_MORA.put("ヱ", "エ'");
        SPECIAL_MORA.put("ヵ", "カ'");
        SPECIAL_MORA.put("ヶ", "ケ'");
        SPECIAL_MORA.put("ッ", "ツ'");   // standalone small tsu: a short, clean "tsu"
        SPECIAL_MORA.put("ン", "ン'");
        SPECIAL_MORA.put("ァ", "ア'");
        SPECIAL_MORA.put("ィ", "イ'");
        SPECIAL_MORA.put("ゥ", "ウ'");
        SPECIAL_MORA.put("ェ", "エ'");
        SPECIAL_MORA.put("ォ", "オ'");
        SPECIAL_MORA.put("ャ", "ヤ'");
        SPECIAL_MORA.put("ュ", "ユ'");
        SPECIAL_MORA.put("ョ", "ヨ'");
        SPECIAL_MORA.put("ヮ", "ワ'");
        SPECIAL_MORA.put("ヷ", "ヴァ'");
        SPECIAL_MORA.put("ヸ", "ヴィ'");
        SPECIAL_MORA.put("ヹ", "ヴェ'");
        SPECIAL_MORA.put("ヺ", "ヴォ'");
    }

    /**
     * Conservative whole-word readings for the genuinely ambiguous homographs that
     * OpenJTalk may choose the wrong reading for in isolation (一人 / 二人 / 上手 /
     * 下手 / 方 / 何, ...). Applied ONLY when the cleaned text equals the word exactly,
     * so normal compounds and full sentences keep OpenJTalk's own contextual reading.
     *
     * <p>Unambiguous kanji words (学生 / 先生 / 大丈夫 / 一番 / 皆さん / 何時 / 何人 /
     * お母さん / お父さん / お兄さん / お姉さん / 弟 / 妹) are deliberately NOT rewritten
     * to hiragana: OpenJTalk's MeCab dictionary produces far more accurate Tokyo pitch
     * accent on the natural kanji form than on a pure-hiragana rewrite.
     */
    private static final Map<String, String> COMMON_READINGS = new HashMap<>();

    static {
        COMMON_READINGS.put("私", "わたし");
        COMMON_READINGS.put("日本", "にほん");
        COMMON_READINGS.put("今日", "きょう");
        COMMON_READINGS.put("明日", "あした");
        COMMON_READINGS.put("昨日", "きのう");
        COMMON_READINGS.put("一人", "ひとり");
        COMMON_READINGS.put("二人", "ふたり");
        COMMON_READINGS.put("大人", "おとな");
        COMMON_READINGS.put("上手", "じょうず");
        COMMON_READINGS.put("下手", "へた");
        COMMON_READINGS.put("方", "かた");
        COMMON_READINGS.put("何", "なに");
    }

    private JaG2p() {
    }

    /**
     * Normalises text for OpenJTalk: strips speaker labels and brackets, keeps only the
     * kana reading of parenthetical furigana, joins learner spacing between Japanese
     * characters (so particles は / へ keep their authentic "wa" / "e" readings), turns
     * quiz blanks into a short pause, and keeps kanji/kana/digits intact. Remaining
     * whitespace collapses to a single space — never a fake comma pause.
     */
    public static String cleanJapanese(String raw) {
        if (raw == null) return "";
        String text = Normalizer.normalize(raw, Normalizer.Form.NFKC);
        text = text.replace("\r\n", "\n").replace('\r', '\n');

        text = SPEAKER.matcher(text).replaceAll(" ");
        text = BLANK.matcher(text).replaceAll("、");
        // Furigana first: 学生(がくせい) -> がくせい (the author's exact reading), then
        // drop non-kana explanatory notes, and only then strip the remaining brackets.
        text = KANJI_FURIGANA.matcher(text).replaceAll("$2");
        text = NON_KANA_NOTE.matcher(text).replaceAll("");
        text = BRACKETS.matcher(text).replaceAll("");
        text = SYMBOL_PAUSE.matcher(text).replaceAll("、");
        text = TILDE.matcher(text).replaceAll("");
        text = CONTROL.matcher(text).replaceAll("");

        // Keep Japanese question/exclamation marks; NFKC has folded them to ASCII.
        text = text.replace('?', '\uFF1F').replace('!', '\uFF01');

        // Join spaces directly between Japanese characters BEFORE touching any other
        // whitespace: わたしは がくせいです -> わたしはがくせいです and 私 は 学生 です
        // -> 私は学生です, restoring 100% authentic OpenJTalk grammar parsing (は→wa,
        // へ→e, natural Tokyo pitch accent) instead of choppy fake-comma pauses.
        text = JP_INNER_SPACE.matcher(text).replaceAll("");
        // Remaining spaces (after punctuation, around ASCII, ...) become a single plain
        // space, never an inserted comma; formatting space next to 。、！？ is dropped.
        text = SPACE_RUN.matcher(text).replaceAll(" ");
        text = SPACE_NEXT_TO_JP_PUNCT.matcher(text).replaceAll("");
        text = PAUSE_RUN.matcher(text).replaceAll("、");
        text = PAUSE_BEFORE_PUNCT.matcher(text).replaceAll("$1");
        text = STRAY_PAUSE_AFTER_NEWLINE.matcher(text).replaceAll("\n");
        text = STRAY_PAUSE_BEFORE_NEWLINE.matcher(text).replaceAll("\n");

        text = text.replaceAll("_{1,}", "");
        text = text.replaceAll("[。]{2,}", "。");
        text = text.replaceAll("[！]{2,}", "！");
        text = text.replaceAll("[？]{2,}", "？");
        text = LEADING_PAUSE.matcher(text).replaceAll("");
        text = TRAILING_PAUSE.matcher(text).replaceAll("");
        return normalizeCommonReadings(text.trim());
    }

    /**
     * Rewrites a standalone beginner word to its unambiguous kana reading. Only exact
     * whole-string matches are replaced; compounds and sentences are never touched, so
     * OpenJTalk keeps full contextual control everywhere else.
     */
    private static String normalizeCommonReadings(String text) {
        String reading = COMMON_READINGS.get(text.trim());
        return reading != null ? reading : text;
    }

    /**
     * Converts a single isolated 1-mora kana (あ / き / きゃ / ファ / ッ / ン, i.e. one
     * mora head plus optional small vowel / yoon tails) to VOICEVOX's AquesTalk-like
     * kana notation with an explicit accent mark, so one lone kana is not flattened
     * into a whispered monotone.
     *
     * <p>Every input of two or more morae (あお / あう / あおい / いえ / うえ / いいえ /
     * がくせい, ...) returns {@code null}: such words must go through OpenJTalk
     * {@code createAudioQuery(text, style)} to keep their authentic Tokyo pitch accent
     * (青い L-H-L, 家 L-H, 上 L-H). The old 2-3 mora vowel-run branch forced the accent
     * nucleus onto mora 1, which is phonologically wrong in Tokyo Japanese, and has
     * been removed completely.
     *
     * @return the kana notation, or {@code null} when the input is not a single
     *         isolated 1-mora kana (kanji, latin letters, digits, punctuation,
     *         multi-mora words, ...). Callers must then fall back to
     *         {@code createAudioQuery(text, styleId)}.
     */
    public static String toAquesTalkKana(String raw) {
        if (raw == null) return null;
        String text = Normalizer.normalize(raw, Normalizer.Form.NFKC).trim();
        if (text.isEmpty()) return null;

        StringBuilder katakana = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= '\u3041' && c <= '\u3096') c = (char) (c + 0x60);
            katakana.append(c);
        }
        String kana = katakana.toString();

        // At most three chars: one mora head plus optional small kana tails.
        if (kana.length() > 3) return null;
        for (int i = 0; i < kana.length(); i++) {
            char c = kana.charAt(i);
            if (c < '\u30A1' || c > '\u30FA') return null;
        }

        String special = SPECIAL_MORA.get(kana);
        if (special != null) return special;

        // One mora, optionally followed by a small vowel / yoon: at most three chars.
        if (isMoraHead(kana.charAt(0)) && allMoraTails(kana, 1)) {
            return kana + "'";
        }
        // Everything else (any 2+ mora word, bare-vowel runs included) stays on the
        // OpenJTalk text path for authentic Tokyo pitch accent.
        return null;
    }

    /**
     * Always {@code false}: bare-vowel runs are no longer hijacked onto the kana query.
     * Every 2+ mora word (あお / あう / あおい / いえ / うえ / いいえ / がくせい, ...)
     * goes cleanly through OpenJTalk {@code createAudioQuery(text, style)} so it keeps
     * its authentic Tokyo pitch accent (青い L-H-L, 家 L-H, 上 L-H). Kept only for
     * source compatibility with older callers.
     */
    public static boolean isVowelRun(String raw) {
        return false;
    }

    private static boolean isMoraHead(char c) {
        if (c < '\u30A1' || c > '\u30FA') return false;
        switch (c) {
            case 'ァ': case 'ィ': case 'ゥ': case 'ェ': case 'ォ':
            case 'ッ':
            case 'ャ': case 'ュ': case 'ョ':
            case 'ヮ': case 'ヵ': case 'ヶ':
                return false;
            default:
                return true;
        }
    }

    private static boolean isMoraTail(char c) {
        switch (c) {
            case 'ァ': case 'ィ': case 'ゥ': case 'ェ': case 'ォ':
            case 'ャ': case 'ュ': case 'ョ':
                return true;
            default:
                return false;
        }
    }

    /** True when every char from {@code from} on is a small kana that rides the head mora. */
    private static boolean allMoraTails(String kana, int from) {
        for (int i = from; i < kana.length(); i++) {
            if (!isMoraTail(kana.charAt(i))) return false;
        }
        return true;
    }

    /**
     * Builds VOICEVOX's AquesTalk-like kana notation for an EXPLICIT Tokyo pitch accent
     * (v4.2.0). The caller supplies the exact kana {@code reading} of a word and its
     * dictionary accent nucleus {@code accent} (0 = 平板, 1 = 頭高, 2..n-1 = 中高,
     * n = 尾高 for an n-mora word).
     *
     * <p>VOICEVOX Core 0.17.1 rule (verified in {@code voicevox_core.h} line 1579,
     * {@code コンニチワ'}): EVERY accent phrase MUST contain exactly one apostrophe
     * {@code '} marking the accent nucleus — the mora after which the pitch drops.
     * Without it the phrase is rejected or flattened into a monotone.
     *
     * <ul>
     *   <li>頭高 / 中高 ({@code 1 <= accent < moras}): the apostrophe goes right after
     *       mora {@code accent} (1-indexed). 青 あお 1 → {@code ア'オ}, 雨 あめ 1 →
     *       {@code ア'メ}, 箸 はし 1 → {@code ハ'シ}, 青い あおい 2 → {@code アオ'イ},
     *       熱い あつい 2 → {@code アツ'イ}.</li>
     *   <li>平板 ({@code accent == 0}) or 尾高 ({@code accent >= moras}): the apostrophe
     *       is appended after the LAST mora. 飴 あめ 0 → {@code アメ'}, 端 はし 0 →
     *       {@code ハシ'}, 鼻 はな 0 → {@code ハナ'}, 橋 はし 2 → {@code ハシ'},
     *       花 はな 2 → {@code ハナ'}.</li>
     * </ul>
     *
     * <p>Normalisation: NFKC, hiragana (ぁ-ゖ) → katakana (ァ-ヶ), ヲ → オ, spaces and
     * interpuncts (・ / ･) stripped. The result must be pure katakana + ー; any other
     * character (kanji, latin, digits, punctuation) returns {@code null} so the caller
     * falls back to the OpenJTalk text query.
     *
     * <p>Mora splitting is exact: every base katakana (including ッ, ン and ー) starts a
     * new mora, and any following small combining kana (ァィゥェォャュョヮ) attaches to
     * the SAME mora, so キャ, シュ, ティ and ファ each count as one mora.
     *
     * @return the accented kana notation, or {@code null} when {@code accent < 0},
     *         {@code reading} is null/empty, the reading is not pure katakana, or it
     *         contains no moras.
     */
    public static String toAccentedAquesTalkKana(String reading, int accent) {
        if (accent < 0 || reading == null || reading.isEmpty()) return null;
        String katakana = normalizeToKatakana(reading);
        if (katakana == null || katakana.isEmpty()) return null;
        List<String> moras = splitKatakanaMoras(katakana);
        if (moras.isEmpty()) return null;

        // 1 <= accent < moras.size(): nucleus after mora `accent` (頭高 / 中高).
        // accent == 0 (平板) or accent >= moras.size() (尾高): nucleus after the last mora.
        int nucleus = (accent >= 1 && accent < moras.size()) ? accent : moras.size();
        StringBuilder out = new StringBuilder(katakana.length() + 1);
        for (int i = 0; i < moras.size(); i++) {
            out.append(moras.get(i));
            if (i + 1 == nucleus) out.append('\'');
        }
        return out.toString();
    }

    /**
     * Counts the exact Japanese morae of a kana reading, using the same normalisation
     * and splitting rules as {@link #toAccentedAquesTalkKana(String, int)} (キャ / シュ /
     * ティ / ファ = 1 mora each; ッ, ン, ー = 1 mora each). Returns 0 for null/empty
     * input or a reading that is not pure katakana + ー.
     */
    public static int countKatakanaMoras(String reading) {
        if (reading == null || reading.isEmpty()) return 0;
        String katakana = normalizeToKatakana(reading);
        if (katakana == null || katakana.isEmpty()) return 0;
        return splitKatakanaMoras(katakana).size();
    }

    /**
     * NFKC + hiragana→katakana + ヲ→オ + space/interpunct stripping for the explicit
     * accent path. Returns {@code null} as soon as a character outside pure katakana
     * (ァ-ヶ) + ー survives, so kanji / latin / digits never reach the kana query.
     */
    private static String normalizeToKatakana(String reading) {
        String text = Normalizer.normalize(reading, Normalizer.Form.NFKC);
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= '\u3041' && c <= '\u3096') c = (char) (c + 0x60);
            if (c == 'ヲ') c = 'オ';
            if (c == ' ' || c == '\t' || c == '\u3000' || c == '・' || c == '･') continue;
            if (c == '\u30FC') { // ー long-vowel mark is a mora of its own
                out.append(c);
                continue;
            }
            if (c < '\u30A1' || c > '\u30F6') return null;
            out.append(c);
        }
        return out.toString();
    }

    /**
     * Splits pure katakana into exact morae: each base kana (including ッ, ン, ー) starts
     * a mora; any following small combining kana (ァィゥェォャュョヮ) rides the SAME mora.
     * A leading small kana with no head still forms its own mora rather than being lost.
     */
    private static List<String> splitKatakanaMoras(String katakana) {
        List<String> moras = new ArrayList<>();
        StringBuilder current = new StringBuilder(3);
        for (int i = 0; i < katakana.length(); i++) {
            char c = katakana.charAt(i);
            if (isCombiningSmallKana(c) && current.length() > 0) {
                current.append(c);
            } else {
                if (current.length() > 0) moras.add(current.toString());
                current.setLength(0);
                current.append(c);
            }
        }
        if (current.length() > 0) moras.add(current.toString());
        return moras;
    }

    /** The small combining kana that attach to the preceding mora head (ャュョ included). */
    private static boolean isCombiningSmallKana(char c) {
        switch (c) {
            case 'ァ': case 'ィ': case 'ゥ': case 'ェ': case 'ォ':
            case 'ャ': case 'ュ': case 'ョ': case 'ヮ':
                return true;
            default:
                return false;
        }
    }

    /**
     * Splits a sentence for synthesis. Prefers hard punctuation, then Japanese commas,
     * then a plain character limit, and never splits a surrogate pair in half.
     */
    public static List<String> splitChunks(String text, int maxChars) {
        if (maxChars < 1) throw new IllegalArgumentException("maxChars must be positive");
        List<String> chunks = new ArrayList<>();
        if (text == null) return chunks;
        int start = 0;
        while (start < text.length()) {
            int limit = start + Math.min(maxChars, text.length() - start);
            int end = start;
            int soft = start;
            while (end < limit) {
                char c = text.charAt(end++);
                if ("。！？.!?\n".indexOf(c) >= 0) break;
                if ("、，, \u3000".indexOf(c) >= 0) soft = end;
            }
            if (end == limit && end < text.length() && "。！？.!?\n".indexOf(text.charAt(end - 1)) < 0) {
                if (soft > start + maxChars / 2) end = soft;
                else if (end > start + 1 && Character.isHighSurrogate(text.charAt(end - 1))) end--;
            }
            String chunk = text.substring(start, end).trim();
            if (!chunk.isEmpty()) chunks.add(chunk);
            start = end;
        }
        return chunks;
    }
}