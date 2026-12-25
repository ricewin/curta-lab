import type { ChallengeItem, HistoryItem, LessonItem } from '../types/curta';

export const HISTORY_TIMELINE: HistoryItem[] = [
  {
    year: '1938',
    title: 'ポケット計算機の構想',
    summary: 'ウィーンの計算機メーカーで働いていたクルト・ヘルツシュタルクが、手のひらに収まる円筒形の機械式計算機を着想。',
    detail:
      '当時の計算機は机いっぱいの大きさで数kgもありました。彼は「1本の段付き歯車を中央に置き、周囲に桁ごとの伝動軸を放射状に並べる」という逆転の発想で超小型化の糸口を掴みます。',
    cameraPreset: 'hero',
    cutaway: 0,
    exploded: 0,
  },
  {
    year: '1943',
    title: '極限環境での設計完成',
    summary: '第二次世界大戦中、ブーヘンヴァルト強制収容所に収監されながらも、余暇の時間に紙片へ詳細な機械図面を描き続けました。',
    detail:
      '減算のための「逆回転」ができない構造上の壁を、「9の補数」を備えた第2の歯列を同じドラムに刻み、ハンドルを引き上げるだけで切り替えるという独創的な仕組みで突破しました。',
    cameraPreset: 'drum',
    cutaway: 0.9,
    exploded: 0.2,
  },
  {
    year: '1948',
    title: 'リヒテンシュタインで製品化',
    summary: '戦後、リヒテンシュタイン公国のコンティナ社（Contina AG）で量産開始。「クルタ（Curta）Type I」が誕生。',
    detail:
      '「ペッパーミル（胡椒挽き）」の愛称で親しまれたType Iは、約600個の精密部品で構成され、重量はわずか230g。電気なしで11桁の加減乗除・開平まで瞬時にこなしました。',
    cameraPreset: 'side',
    cutaway: 0,
    exploded: 0,
  },
  {
    year: '1950s–60s',
    title: 'ラリー競技と技術者の必携品',
    summary: 'モンテカルロ・ラリーなどの航法士（コ・ドライバー）が、揺れる車内でタイム計算に愛用。',
    detail:
      '片手で握って親指でハンドルを回せる堅牢な構造は、砂利道を走るラリーカー内や測量現場、航空計算に最適でした。1970年代の電子電卓普及までに約14万台が製造されました。',
    cameraPreset: 'carriage',
    cutaway: 0.35,
    exploded: 0,
  },
];

export const MECHANISM_LESSONS: LessonItem[] = [
  {
    id: 'stepped-drum',
    number: '01',
    title: '段付き歯車（ライプニッツ車）',
    subtitle: '中央の真鍮ドラムが計算の心臓部',
    body: 'クルタの中央には、長さの異なる9本の歯（1〜9）を段階的に刻んだ「段付き歯車」が納まっています。外周のセットレバーを動かすと内部の歯車が上下にスライドし、ハンドル1回転で噛み合う歯の数が決まります。',
    keyPoint: '0の位置では歯が1枚も噛み合わず、5の位置ではちょうど5枚の歯が伝わります。',
    cameraPreset: 'drum',
    cutaway: 0.95,
    exploded: 0.15,
    highlight: 'drum',
    demoActionLabel: '123 をセットして加算を実演',
    demoKind: 'add-step',
  },
  {
    id: 'complement-sub',
    number: '02',
    title: '引き上げて引く「9の補数」',
    subtitle: '逆回転なしで引き算を実現する発明',
    body: '精密な歯車は逆回転すると遊びや引っかかりが生じます。そこでクルタは、ハンドルを上に「カチッ」と引き上げると赤いリングが見え、同じ右回りのまま「9の補数ドラム」に噛み合う仕組みを採用しました。',
    keyPoint: '例えば「−123」は「+999...9877」とみなして足すことで、同じ回転方向で正確な引き算ができます。',
    cameraPreset: 'crank',
    cutaway: 0.75,
    exploded: 0.25,
    highlight: 'crank',
    demoActionLabel: '引き上げて減算を実演',
    demoKind: 'sub-complement',
  },
  {
    id: 'carriage-mul',
    number: '03',
    title: 'キャリッジ移動と高速かけ算',
    subtitle: '上のリングを回して桁を10倍ずつシフト',
    body: '上部リング（キャリッジ）を1桁目から2桁目（×10）に回すと、入力した数値が10倍の位へ加算されます。125 × 24 を求めるには、2桁目で2回、1桁目で4回だけハンドルを回せば完了です。',
    keyPoint: '24回も回す必要はなく、わずか「2 + 4 = 6回転」で計算できます。',
    cameraPreset: 'carriage',
    cutaway: 0.65,
    exploded: 0.1,
    highlight: 'carriage',
    demoActionLabel: '125 × 24 を自動実演',
    demoKind: 'mul-shift',
  },
  {
    id: 'carry-clear',
    number: '04',
    title: '桁上がりとクリアレバー',
    subtitle: '9→0の連動送り＆一瞬でゼロリセット',
    body: '結果ダイヤルが9から0へ回る瞬間、内部のキャリーピンが次の桁を1つだけ押し上げます。計算が終わったら上部のクリアレバーをぐるりと1周回すと、ラックギアが全ダイヤルを一瞬で0に揃えます。',
    keyPoint: '連続する「999 + 1 → 1000」の連鎖桁上がりも、歯車の位相をずらすことで1回転で処理します。',
    cameraPreset: 'registers',
    cutaway: 0.6,
    exploded: 0.45,
    highlight: 'registers',
    demoActionLabel: '999 + 1 の桁上がりを実演',
    demoKind: 'carry-clear',
  },
];

export const CHALLENGES: ChallengeItem[] = [
  {
    id: 'add-basic',
    title: '足し算に慣れる',
    expression: '123 + 456 = 579',
    targetResult: 579,
    hint: '① 入力に「123」を入れてハンドルを1回 → ② 入力に「456」を入れてもう一度回します。',
    steps: [
      '結果と回転数をクリアして 0 にする',
      'セットレバーで 123 を入力し、＋状態で1回転',
      'セットレバーで 456 を入力し、＋状態で1回転',
    ],
  },
  {
    id: 'mul-shift',
    title: 'キャリッジでかけ算',
    expression: '125 × 24 = 3,000',
    targetResult: 3000,
    hint: '入力「125」のまま、桁を ×10 にして2回転、×1 に戻して4回転！',
    steps: [
      'セットレバーで 125 を入力する',
      '桁倍率を ×10（2の位置）にしてハンドルを2回',
      '桁倍率を ×1（1の位置）に戻してハンドルを4回',
    ],
  },
  {
    id: 'sub-lift',
    title: '引き算（補数モード）',
    expression: '1,000 − 350 = 650',
    targetResult: 650,
    hint: '1,000 を入れてからハンドルを「引き上げ（−）」、350 をセットして1回転します。',
    steps: [
      'セットレバーで 1000 を入力し、＋状態で1回転',
      '減算（引き上げ）モードに切り替える',
      'セットレバーで 350 を入力し、−状態で1回転',
    ],
  },
];
