/**
 * genko-library.js — 書架（読書室）の蔵書データ。
 *
 * ■ 収録基準
 *   1. 日本国内で著作権が消滅していること。
 *   2. 青空文庫で「公開中」であること（作業中のものは含めない）。
 *   3. 人物ID・作品IDを青空文庫の作家別作品リストで実際に確認したもののみ。
 *
 *   3 が重要である。書名だけで載せると、存在しない作品や、翻訳の著作権が
 *   残っている作品を掲載してしまう。ここに並んでいる作品はすべて
 *   https://www.aozora.gr.jp/index_pages/person{personId}.html の
 *   「公開中の作品」欄に実在を確認済み。
 *
 * ■ 同じ作品が複数ある場合
 *   青空文庫には「新字新仮名」「新字旧仮名」「旧字旧仮名」が並存する作品がある。
 *   現代の書き手が読みやすいよう、原則として新字新仮名を選び、
 *   無い場合のみ新字旧仮名を採った。採用した表記は notation に記す。
 *
 * ■ 解説文（learn / guide）について
 *   人が書いた固定文である。生成AIによる自動生成は行っていない。
 *   将来の読書サポート機能（読者の反応をもとにした解説の拡充）は、
 *   この静的なテンプレートを土台として上に載せる設計にしてある。
 *   詳しくは genko-reading-support.js を参照。
 */

/** 分類。書架の大見出しになる。 */
export const CATEGORIES = [
  { id: "plot",       name: "構成・プロット",   desc: "読者を最後まで離さない骨格の作り方" },
  { id: "character",  name: "人物造形・心理",   desc: "人物の業や弱さを魅力に変える書き方" },
  { id: "rhetoric",   name: "文章・レトリック", desc: "語彙・リズム・比喩といった文の手ざわり" },
  { id: "scene",      name: "情景・世界観",     desc: "読者の脳内に映像を結ばせる描写" },
  { id: "classic",    name: "古典文体",         desc: "格調とリズムを支える文語・漢文調の骨格" },
  { id: "theory",     name: "創作論・批評",     desc: "書き手自身が語った設計思想" }
];

/** 技法タグ。作品を「いま学びたいこと」から逆引きするために使う。 */
export const TAGS = [
  "伏線", "信頼できない語り手", "一人称", "三人称", "心理描写", "情景描写",
  "五感", "文体", "短編構成", "長編構成", "どんでん返し", "世界観構築",
  "会話", "象徴", "比喩", "群像", "書簡体", "寓話", "冒頭", "結末", "創作論"
];

/** 難易度。1から順に、初めて読む人でも入りやすい順。 */
export const LEVELS = {
  1: { name: "入門", desc: "文章が平明で、初めて古典を読む人でも通しやすい" },
  2: { name: "中級", desc: "旧仮名や言い回しに慣れが要るが、筋は追いやすい" },
  3: { name: "上級", desc: "文語調や構成の込み入りがあり、腰を据えて読む必要がある" }
};

/** 作家。personId は青空文庫の人物ID。 */
export const AUTHORS = {
  879: { name: "芥川竜之介", kana: "あくたがわ りゅうのすけ", life: "1892–1927",
         about: "古典や説話から題材を採り、文体を作品ごとに変えた短編の名手。" },
  148: { name: "夏目漱石",   kana: "なつめ そうせき",       life: "1867–1916",
         about: "近代日本語の文章を作った一人。長編の構成力と人間の業の描写。" },
  35:  { name: "太宰治",     kana: "だざい おさむ",         life: "1909–1948",
         about: "読者に直接語りかける独白の技術。弱さを求心力に変える書き手。" },
  129: { name: "森鴎外",     kana: "もり おうがい",         life: "1862–1922",
         about: "擬古文の格調と、歴史的事実を小説へ翻案する構成力。" },
  119: { name: "中島敦",     kana: "なかじま あつし",       life: "1909–1942",
         about: "漢文調の緊密な文体で、人間の自意識と狂気を彫り出した。" },
  81:  { name: "宮沢賢治",   kana: "みやざわ けんじ",       life: "1896–1933",
         about: "造語と音の感覚で、自然そのものを登場人物のように立ち上げる。" },
  121: { name: "新美南吉",   kana: "にいみ なんきち",       life: "1913–1943",
         about: "視点のすれ違いから劇的な結末を作る、静かで残酷な語り口。" }
};

/**
 * 蔵書。
 *   id         … アプリ内で使う一意なキー。URLに載るので変更しないこと。
 *   personId   … 青空文庫の人物ID。
 *   workId     … 青空文庫の作品ID。
 *   notation   … 採用した文字遣い。
 *   cat        … CATEGORIES の id。
 *   tags       … TAGS の部分集合。
 *   level      … 1〜3。
 *   len        … 掌編 / 短編 / 中編 / 長編。写経モードの目安に使う。
 *   learn      … この作品から何を学べるか（1文）。
 *   guide      … 読み進めるときのつまずきポイントと対処（任意）。
 */
export const WORKS = [
  /* ── 芥川竜之介 ─────────────────────────────── */
  { id: "akutagawa-rashomon", personId: 879, workId: 127, notation: "新字新仮名",
    title: "羅生門", cat: "plot", tags: ["結末", "心理描写", "短編構成"], level: 1, len: "短編",
    learn: "『今昔物語集』の筋から、人間のエゴイズムだけを抽出して短編に仕立て直す手つき。",
    guide: "下人の心が二転三転する。どの一文で気持ちが切り替わったかに印を付けながら読むと構造が見える。" },

  { id: "akutagawa-hana", personId: 879, workId: 42, notation: "新字新仮名",
    title: "鼻", cat: "character", tags: ["心理描写", "短編構成"], level: 1, len: "短編",
    learn: "「他人の不幸を惜しむ傍観者のエゴ」という一点を、短い挿話だけで示しきる圧縮の技術。" },

  { id: "akutagawa-kumo", personId: 879, workId: 92, notation: "新字新仮名",
    title: "蜘蛛の糸", cat: "plot", tags: ["寓話", "象徴", "結末"], level: 1, len: "掌編",
    learn: "単純な教訓を、視覚的に鮮烈な一場面へ落とし込む寓話の作り方。" },

  { id: "akutagawa-yabu", personId: 879, workId: 179, notation: "新字新仮名",
    title: "藪の中", cat: "plot", tags: ["信頼できない語り手", "群像", "伏線"], level: 2, len: "短編",
    learn: "同じ事件を複数の証言で語らせ、真相を確定させないまま緊張を保つ構造。",
    guide: "誰が何を隠したいのかを人物ごとにメモしながら読む。矛盾点そのものが作品の主題になっている。" },

  { id: "akutagawa-jigoku", personId: 879, workId: 60, notation: "新字旧仮名",
    title: "地獄変", cat: "character", tags: ["三人称", "心理描写", "結末"], level: 2, len: "短編",
    learn: "語り手を「事件を目撃した使用人」に固定することで生まれる、事実と評価のずれ。" },

  { id: "akutagawa-imogayu", personId: 879, workId: 55, notation: "新字旧仮名",
    title: "芋粥", cat: "character", tags: ["心理描写", "結末"], level: 2, len: "短編",
    learn: "欲望が叶った瞬間に訪れる虚無を、ひとつの食べ物だけで描ききる主題の絞り方。" },

  { id: "akutagawa-torokko", personId: 879, workId: 43016, notation: "新字新仮名",
    title: "トロッコ", cat: "scene", tags: ["情景描写", "五感", "結末"], level: 1, len: "掌編",
    learn: "行きの高揚と帰りの不安を、風景の変化だけで書き分ける感情の外在化。" },

  { id: "akutagawa-toshishun", personId: 879, workId: 43015, notation: "新字新仮名",
    title: "杜子春", cat: "plot", tags: ["寓話", "世界観構築", "結末"], level: 1, len: "短編",
    learn: "試練を三段に配置して主人公の価値観を反転させる、王道の構成。" },

  { id: "akutagawa-mikan", personId: 879, workId: 43017, notation: "新字新仮名",
    title: "蜜柑", cat: "scene", tags: ["情景描写", "五感", "結末"], level: 1, len: "掌編",
    learn: "陰鬱な色調を積み上げてから一色だけを差し込む、色彩による感情の転換。" },

  { id: "akutagawa-butoukai", personId: 879, workId: 28, notation: "新字旧仮名",
    title: "舞踏会", cat: "scene", tags: ["情景描写", "五感", "結末"], level: 2, len: "掌編",
    learn: "華やかな場面の細部を積み、最後の一言で時間の層をひっくり返す幕引き。" },

  { id: "akutagawa-gesaku", personId: 879, workId: 38, notation: "新字新仮名",
    title: "戯作三昧", cat: "theory", tags: ["創作論", "心理描写"], level: 2, len: "短編",
    learn: "書けない作家の内面を通して、創作という行為そのものを描く自己言及の手法。" },

  { id: "akutagawa-aru-ahou", personId: 879, workId: 19, notation: "新字旧仮名",
    title: "或阿呆の一生", cat: "rhetoric", tags: ["文体", "一人称", "象徴"], level: 3, len: "短編",
    learn: "番号を振った断章を並べるだけで一生を構成する、極端な省略の文体。",
    guide: "筋を追おうとすると読めない。一つ一つの断章を独立した短詩として味わうと入りやすい。" },

  { id: "akutagawa-shuju", personId: 879, workId: 158, notation: "新字新仮名",
    title: "侏儒の言葉", cat: "theory", tags: ["創作論", "文体"], level: 2, len: "短編",
    learn: "逆説と皮肉を最短の文に畳み込む、アフォリズムの言語化訓練。" },

  { id: "akutagawa-bungei", personId: 879, workId: 26, notation: "新字旧仮名",
    title: "文芸的な、余りに文芸的な", cat: "theory", tags: ["創作論"], level: 3, len: "中編",
    learn: "「筋のない小説」を巡る谷崎潤一郎との論争。物語性と文章の価値をどう天秤にかけるか。",
    guide: "全編を通読しなくてよい。目次的に節を拾い、興味の湧いた論点だけ読むのが実用的。" },

  /* ── 夏目漱石 ─────────────────────────────── */
  { id: "soseki-kokoro", personId: 148, workId: 773, notation: "新字新仮名",
    title: "こころ", cat: "plot", tags: ["伏線", "長編構成", "書簡体", "一人称"], level: 2, len: "長編",
    learn: "前半で提示した謎を、後半まるごとの告白で回収する二重構造。",
    guide: "上・中・下の三部。下（先生の遺書）から読み返すと、上の何気ない描写がすべて伏線だったと分かる。" },

  { id: "soseki-botchan", personId: 148, workId: 752, notation: "新字新仮名",
    title: "坊っちゃん", cat: "character", tags: ["一人称", "文体", "会話"], level: 1, len: "中編",
    learn: "人物の性格と語り口を完全に一致させる技術。地の文そのものが人物造形になっている。" },

  { id: "soseki-wagahai", personId: 148, workId: 789, notation: "新字新仮名",
    title: "吾輩は猫である", cat: "character", tags: ["一人称", "会話", "文体"], level: 2, len: "長編",
    learn: "人間でない語り手を置くことで、社会を俯瞰しつつ批評する視点の獲得。",
    guide: "長いが筋の連続性は薄い。章単位で切って読んでも損なわれない構成になっている。" },

  { id: "soseki-sanshiro", personId: 148, workId: 794, notation: "新字新仮名",
    title: "三四郎", cat: "character", tags: ["長編構成", "象徴", "心理描写"], level: 2, len: "長編",
    learn: "「ストレイシープ」のような象徴語を要所に配置し、主人公の迷いを一語に集約する設計。" },

  { id: "soseki-yumejuya", personId: 148, workId: 799, notation: "新字新仮名",
    title: "夢十夜", cat: "scene", tags: ["情景描写", "象徴", "世界観構築"], level: 1, len: "短編",
    learn: "短い一話ごとに独立した幻想世界を成立させる、掌編の器の作り方。",
    guide: "十話それぞれ独立している。まず第一夜と第三夜だけ読んで、書き出しの引き込み方を比べるとよい。" },

  { id: "soseki-kusamakura", personId: 148, workId: 776, notation: "新字新仮名",
    title: "草枕", cat: "rhetoric", tags: ["文体", "情景描写", "比喩"], level: 3, len: "中編",
    learn: "筋をほとんど持たせず、文章の手ざわりだけで読ませる「非人情」の文体実験。" },

  { id: "soseki-sorekara", personId: 148, workId: 56143, notation: "新字新仮名",
    title: "それから", cat: "character", tags: ["長編構成", "心理描写"], level: 2, len: "長編",
    learn: "動かない主人公が動く瞬間まで、社会的な圧を少しずつ積む長編の圧力設計。" },

  { id: "soseki-mon", personId: 148, workId: 785, notation: "新字新仮名",
    title: "門", cat: "character", tags: ["長編構成", "心理描写"], level: 2, len: "長編",
    learn: "過去の罪を直接書かず、日常の些事の積み重ねだけで澱のように滲ませる手法。" },

  { id: "soseki-kojinshugi", personId: 148, workId: 772, notation: "新字新仮名",
    title: "私の個人主義", cat: "theory", tags: ["創作論"], level: 1, len: "短編",
    learn: "外部の権威に頼らず「自己本位」を掘り当てるまでの過程。書く動機を点検するための一篇。" },

  { id: "soseki-kaika", personId: 148, workId: 759, notation: "新字新仮名",
    title: "現代日本の開化", cat: "theory", tags: ["創作論"], level: 2, len: "短編",
    learn: "時代そのものが抱える不安を言語化する視点。作品の背景設定に厚みを与える。" },

  { id: "soseki-sousakuka", personId: 148, workId: 1102, notation: "新字新仮名",
    title: "創作家の態度", cat: "theory", tags: ["創作論"], level: 2, len: "中編",
    learn: "作者が読者と社会にどう向き合うか。作品より先に立つべき姿勢についての講演。" },

  { id: "soseki-tetsugaku", personId: 148, workId: 755, notation: "新字新仮名",
    title: "文芸の哲学的基礎", cat: "theory", tags: ["創作論"], level: 3, len: "中編",
    learn: "「意識の連続」という観点から文学を定義し直す試み。描写の粒度を考えるときの土台になる。" },

  { id: "soseki-doutoku", personId: 148, workId: 756, notation: "新字新仮名",
    title: "文芸と道徳", cat: "theory", tags: ["創作論"], level: 2, len: "短編",
    learn: "表現の自由と倫理的制約が衝突する場面で、作者がどう立つかという問題設定。" },

  /* ── 太宰治 ─────────────────────────────── */
  { id: "dazai-ningen", personId: 35, workId: 301, notation: "新字新仮名",
    title: "人間失格", cat: "character", tags: ["一人称", "心理描写", "書簡体"], level: 2, len: "中編",
    learn: "徹底した自己否定が、かえって読者を引き寄せる求心力に変わる独白の力学。",
    guide: "手記の前後に「はしがき」「あとがき」という別人の視点がある。この額縁が作品の意味を決めている。" },

  { id: "dazai-melos", personId: 35, workId: 1567, notation: "新字新仮名",
    title: "走れメロス", cat: "plot", tags: ["短編構成", "結末"], level: 1, len: "短編",
    learn: "制限時間という一本の軸だけで、無駄のない起承転結を作る疾走感の設計。" },

  { id: "dazai-shayo", personId: 35, workId: 1565, notation: "新字新仮名",
    title: "斜陽", cat: "character", tags: ["一人称", "心理描写", "書簡体"], level: 2, len: "中編",
    learn: "没落していく人々の矜持を、複数の書簡と日記を織り交ぜて多声的に描く構成。" },

  { id: "dazai-villon", personId: 35, workId: 2253, notation: "新字新仮名",
    title: "ヴィヨンの妻", cat: "character", tags: ["一人称", "心理描写"], level: 1, len: "短編",
    learn: "語り手を「支える側」に置き換えることで、ダメな男の物語が別の物語に反転する視点操作。" },

  { id: "dazai-matsu", personId: 35, workId: 2317, notation: "新字新仮名",
    title: "待つ", cat: "rhetoric", tags: ["一人称", "文体"], level: 1, len: "掌編",
    learn: "独白だけで一篇を成立させる掌編の最小構成。何も起こらないまま緊張を持続させる。" },

  { id: "dazai-joseito", personId: 35, workId: 275, notation: "新字新仮名",
    title: "女生徒", cat: "rhetoric", tags: ["一人称", "文体", "心理描写"], level: 1, len: "短編",
    learn: "一日の意識の流れをそのまま追う語り。話し言葉のリズムを文章に定着させる技術。" },

  { id: "dazai-fugaku", personId: 35, workId: 270, notation: "新字旧仮名",
    title: "富嶽百景", cat: "scene", tags: ["情景描写", "一人称"], level: 2, len: "短編",
    learn: "同じ対象（富士）を繰り返し描き、そのたび語り手の心境の変化を映し出す反復の使い方。" },

  { id: "dazai-tsugaru", personId: 35, workId: 2282, notation: "新字旧仮名",
    title: "津軽", cat: "scene", tags: ["情景描写", "一人称"], level: 2, len: "長編",
    learn: "紀行の形式を借りて自己を語る。土地の描写と内面の告白を往復させる構成。" },

  { id: "dazai-outou", personId: 35, workId: 308, notation: "新字新仮名",
    title: "桜桃", cat: "character", tags: ["一人称", "心理描写", "結末"], level: 1, len: "掌編",
    learn: "家庭という日常の一場面だけを切り取り、最後の一行で全体の意味を裏返す。" },

  { id: "dazai-otogi", personId: 35, workId: 307, notation: "新字旧仮名",
    title: "お伽草紙", cat: "plot", tags: ["寓話", "文体", "会話"], level: 2, len: "中編",
    learn: "誰もが知る昔話を語り直す翻案の実例。原典との差分そのものが作者の主張になる。" },

  { id: "dazai-nyoze", personId: 35, workId: 1084, notation: "新字新仮名",
    title: "如是我聞", cat: "theory", tags: ["創作論", "文体"], level: 2, len: "短編",
    learn: "既存の文壇的権威への批判を通して、自分の美学を輪郭づける論の立て方。" },

  { id: "dazai-yodan", personId: 35, workId: 42369, notation: "新字新仮名",
    title: "創作余談", cat: "theory", tags: ["創作論"], level: 1, len: "掌編",
    learn: "自分の体験をどう客観化してフィクションに変えたか、作者自身による種明かし。" },

  /* ── 森鴎外 ─────────────────────────────── */
  { id: "ogai-maihime", personId: 129, workId: 58126, notation: "新字新仮名",
    title: "舞姫", cat: "classic", tags: ["文体", "一人称", "心理描写"], level: 3, len: "短編",
    learn: "擬古文による流麗な心理描写。文語のリズムがそのまま後悔の質感になっている。",
    guide: "新字新仮名版でも文語調は残る。声に出して読むと係り結びの流れがつかめ、意味が追いやすくなる。" },

  { id: "ogai-takasebune", personId: 129, workId: 45245, notation: "新字新仮名",
    title: "高瀬舟", cat: "plot", tags: ["会話", "短編構成", "結末"], level: 1, len: "掌編",
    learn: "船上の対話だけで倫理的な問いを立て、答えを出さずに終える短編の型。" },

  { id: "ogai-abe", personId: 129, workId: 673, notation: "新字新仮名",
    title: "阿部一族", cat: "classic", tags: ["群像", "三人称", "長編構成"], level: 2, len: "中編",
    learn: "歴史的事件の裏にある集団心理を、感情を排した筆致で解剖する三人称の距離感。" },

  { id: "ogai-sansho", personId: 129, workId: 689, notation: "新字新仮名",
    title: "山椒大夫", cat: "classic", tags: ["寓話", "三人称"], level: 1, len: "短編",
    learn: "古い説話を、現代にも通じる小説へ翻案する際の取捨選択。" },

  { id: "ogai-vita", personId: 129, workId: 695, notation: "新字新仮名",
    title: "ヰタ・セクスアリス", cat: "character", tags: ["一人称", "心理描写"], level: 2, len: "中編",
    learn: "自分自身を観察対象として突き放す、冷徹な客観視の文体。" },

  { id: "ogai-saigo", personId: 129, workId: 45244, notation: "新字新仮名",
    title: "最後の一句", cat: "plot", tags: ["会話", "結末", "短編構成"], level: 1, len: "掌編",
    learn: "終盤の台詞ひとつに全重量を預ける構成。そこへ至るまでの淡々とした叙述が効いている。" },

  { id: "ogai-rekishi", personId: 129, workId: 684, notation: "新字旧仮名",
    title: "歴史其儘と歴史離れ", cat: "theory", tags: ["創作論"], level: 2, len: "掌編",
    learn: "史実をどこまで守り、どこから離れてよいか。歴史ものを書く前に読む一篇。" },

  { id: "ogai-seinen", personId: 129, workId: 2522, notation: "新字新仮名",
    title: "青年", cat: "character", tags: ["長編構成", "心理描写"], level: 2, len: "長編",
    learn: "文学を志す青年の観察と迷いを通して、同時代の思想地図を書き込む長編の作り。" },

  { id: "ogai-gan", personId: 129, workId: 45224, notation: "新字新仮名",
    title: "雁", cat: "character", tags: ["三人称", "心理描写", "象徴"], level: 2, len: "中編",
    learn: "すれ違いを偶然の積み重ねとして配置し、読者にだけ全体像を見せる視点の設計。" },

  { id: "ogai-kanzan", personId: 129, workId: 1071, notation: "新字新仮名",
    title: "寒山拾得", cat: "classic", tags: ["会話", "寓話"], level: 1, len: "掌編",
    learn: "権威と俗物性の対比を、短い挿話と乾いた語り口だけで示す。" },

  /* ── 中島敦 ─────────────────────────────── */
  { id: "nakajima-sangetsuki", personId: 119, workId: 624, notation: "新字新仮名",
    title: "山月記", cat: "classic", tags: ["文体", "一人称", "心理描写"], level: 2, len: "掌編",
    learn: "漢文調の緊密な文体と、「臆病な自尊心」という自己分析の言語化。",
    guide: "李徴の長い独白が作品の核。ここだけ書き写すと、漢語と和語の配分の妙が体で分かる。" },

  { id: "nakajima-riryo", personId: 119, workId: 1737, notation: "新字新仮名",
    title: "李陵", cat: "classic", tags: ["三人称", "長編構成", "心理描写"], level: 3, len: "中編",
    learn: "歴史記述の隙間に人間の葛藤を差し込む構成力。三人の生き方を並置する群像の作り。" },

  { id: "nakajima-deshi", personId: 119, workId: 1738, notation: "新字新仮名",
    title: "弟子", cat: "classic", tags: ["会話", "心理描写"], level: 2, len: "中編",
    learn: "師弟という関係だけで一篇を持たせる。不器用な人物を敬愛をもって書く距離の取り方。" },

  { id: "nakajima-meijinden", personId: 119, workId: 621, notation: "新字新仮名",
    title: "名人伝", cat: "plot", tags: ["寓話", "結末"], level: 1, len: "掌編",
    learn: "段階的な誇張を積み重ね、最後に一気に脱力させる寓話のリズム。" },

  { id: "nakajima-gojo", personId: 119, workId: 2521, notation: "新字新仮名",
    title: "悟浄出世", cat: "character", tags: ["一人称", "心理描写"], level: 2, len: "短編",
    learn: "既存の物語の脇役に内面を与える二次創作的な発想と、その掘り下げ方。" },

  { id: "nakajima-mojika", personId: 119, workId: 622, notation: "新字新仮名",
    title: "文字禍", cat: "plot", tags: ["寓話", "世界観構築"], level: 2, len: "掌編",
    learn: "「文字には霊がある」という一つの仮定から、論理的に不気味さを積み上げる方法。" },

  /* ── 宮沢賢治 ─────────────────────────────── */
  { id: "miyazawa-ginga", personId: 81, workId: 456, notation: "新字新仮名",
    title: "銀河鉄道の夜", cat: "scene", tags: ["世界観構築", "象徴", "情景描写"], level: 2, len: "中編",
    learn: "死生観という重い主題を、車窓の風景という具体だけで支える象徴の使い方。",
    guide: "未完のため辻褄が合わない箇所がある。整合性より、場面ごとの光の描写に注目して読むとよい。" },

  { id: "miyazawa-chumon", personId: 81, workId: 43754, notation: "新字新仮名",
    title: "注文の多い料理店", cat: "plot", tags: ["伏線", "寓話", "結末"], level: 1, len: "掌編",
    learn: "同じ形式を反復しながら少しずつずらし、読者にだけ真相を先に悟らせる不安の作り方。" },

  { id: "miyazawa-donguri", personId: 81, workId: 43752, notation: "新字新仮名",
    title: "どんぐりと山猫", cat: "scene", tags: ["冒頭", "世界観構築", "会話"], level: 1, len: "掌編",
    learn: "奇想天外な設定を、冒頭の一通の葉書だけで読者に飲み込ませる導入の技術。" },

  { id: "miyazawa-yodaka", personId: 81, workId: 473, notation: "新字新仮名",
    title: "よだかの星", cat: "scene", tags: ["象徴", "情景描写", "結末"], level: 1, len: "掌編",
    learn: "劣等感と自己犠牲を、宇宙規模の光景へ引き上げて昇華させる結末の作法。" },

  { id: "miyazawa-yamanashi", personId: 81, workId: 46605, notation: "新字新仮名",
    title: "やまなし", cat: "rhetoric", tags: ["五感", "比喩", "情景描写"], level: 1, len: "掌編",
    learn: "「クラムボン」のような造語で、意味より先に音と手ざわりを読者に渡す方法。" },

  { id: "miyazawa-matasaburo", personId: 81, workId: 462, notation: "新字新仮名",
    title: "風の又三郎", cat: "scene", tags: ["世界観構築", "会話", "情景描写"], level: 2, len: "中編",
    learn: "自然現象そのものを一人の登場人物として立ち上げる想像力。方言を使った会話の質感。" },

  { id: "miyazawa-gauche", personId: 81, workId: 470, notation: "新字新仮名",
    title: "セロ弾きのゴーシュ", cat: "plot", tags: ["短編構成", "会話"], level: 1, len: "短編",
    learn: "訪問者を順に配置して主人公を成長させる、反復による構成の教科書的な実例。" },

  { id: "miyazawa-nametoko", personId: 81, workId: 1939, notation: "新字新仮名",
    title: "なめとこ山の熊", cat: "scene", tags: ["三人称", "情景描写", "結末"], level: 2, len: "短編",
    learn: "語り手が作中に顔を出す語りの距離感と、それが結末で生む効果。" },

  { id: "miyazawa-otsuberu", personId: 81, workId: 466, notation: "新字新仮名",
    title: "オツベルと象", cat: "plot", tags: ["寓話", "結末", "文体"], level: 1, len: "掌編",
    learn: "章ごとに語り直す形式と、意味を判然とさせない結語が残す余韻。" },

  { id: "miyazawa-budori", personId: 81, workId: 1924, notation: "新字新仮名",
    title: "グスコーブドリの伝記", cat: "plot", tags: ["長編構成", "世界観構築"], level: 2, len: "中編",
    learn: "架空の土地と科学的な設定を、一人の生涯の筋に沿って自然に開示していく手順。" },

  { id: "miyazawa-harutoshura", personId: 81, workId: 1058, notation: "新字旧仮名",
    title: "春と修羅", cat: "rhetoric", tags: ["文体", "比喩", "情景描写"], level: 3, len: "中編",
    learn: "自分の感情を風景に投影する「心象スケッチ」。比喩ではなく等号として書く感覚。",
    guide: "詩集なので通読しなくてよい。序と表題作だけでも、語彙の選び方の異様さは十分に伝わる。" },

  { id: "miyazawa-noumin", personId: 81, workId: 2386, notation: "新字旧仮名",
    title: "農民芸術概論綱要", cat: "theory", tags: ["創作論"], level: 2, len: "掌編",
    learn: "芸術を誰のために作るのかという問い。短い箇条書きの形式そのものが強い文体になっている。" },

  /* ── 新美南吉 ─────────────────────────────── */
  { id: "niimi-gongitsune", personId: 121, workId: 628, notation: "新字新仮名",
    title: "ごん狐", cat: "plot", tags: ["伏線", "結末", "三人称"], level: 1, len: "掌編",
    learn: "読者だけが両者の事情を知っている状態を作り、すれ違いを悲劇に変える情報設計。" },

  { id: "niimi-tebukuro", personId: 121, workId: 637, notation: "新字新仮名",
    title: "手袋を買いに", cat: "scene", tags: ["五感", "情景描写", "会話"], level: 1, len: "掌編",
    learn: "雪と灯りの対比だけで温度を感じさせる、五感に訴える情景描写。" },

  { id: "niimi-lamp", personId: 121, workId: 635, notation: "新字新仮名",
    title: "おじいさんのランプ", cat: "plot", tags: ["長編構成", "結末"], level: 1, len: "短編",
    learn: "時代の変化に取り残される人物を、恨みではなく矜持として描く着地のつけ方。" },

  { id: "niimi-hananokimura", personId: 121, workId: 630, notation: "新字新仮名",
    title: "花のき村と盗人たち", cat: "character", tags: ["会話", "結末"], level: 1, len: "短編",
    learn: "悪人を悪人のまま愛せる書き方。会話の間合いだけで人物の善良さを示す。" },

  { id: "niimi-ushi", personId: 121, workId: 638, notation: "新字新仮名",
    title: "牛をつないだ椿の木", cat: "character", tags: ["三人称", "結末"], level: 1, len: "掌編",
    learn: "小さな親切が時間をまたいで実る構成。因果を急がず寝かせる度胸。" }
];

/** id から作品を引く。 */
export function findWork(id){
  return WORKS.find(w => w.id === id) || null;
}

/** 作家名を引く。 */
export function authorOf(work){
  const a = AUTHORS[work.personId];
  return a ? a.name : "";
}

/** 分類・タグ・難易度・語句で絞り込む。すべて省略可。 */
export function filterWorks({ cat = null, tag = null, level = null, q = "" } = {}){
  const query = String(q).trim();
  return WORKS.filter(w => {
    if (cat && w.cat !== cat) return false;
    if (tag && !w.tags.includes(tag)) return false;
    if (level && w.level !== Number(level)) return false;
    if (query){
      const hay = w.title + " " + authorOf(w) + " " + w.learn + " " + w.tags.join(" ");
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

/** 実際に使われているタグだけを、収録数の多い順で返す。 */
export function usedTags(){
  const count = new Map();
  for (const w of WORKS) for (const t of w.tags) count.set(t, (count.get(t) || 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
