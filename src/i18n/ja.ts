/**
 * Japanese dictionary — the source of truth for message keys.
 * Other dictionaries are typed against this shape, so a missing or
 * extra key is a compile error (caught by the existing CI typecheck).
 *
 * Terminology (shared with the English dictionary):
 *   セットレバー = setting lever / キャリッジ = carriage /
 *   回転カウンタ = revolution counter / 結果レジスタ = result register /
 *   段付き歯車（ドラム） = stepped drum / 9の補数 = nine's complement /
 *   反転レバー = reversing lever / クリアレバー = clearing lever /
 *   ハンドル = crank / 小数点マーカー = decimal marker
 */
export const ja = {
  meta: {
    title: 'クルタ計算機 3D',
    description:
      '1940年代の名機「クルタ計算機 Type I」を3Dグラフィックと心地よい操作音で精密再現。自由計算モードと歴史・仕組みを学べる学習モードを搭載。',
    ogDescription:
      '1940年代の名機「クルタ計算機 Type I」を3Dグラフィックと心地よい操作音で精密再現。',
  },
  header: {
    title: 'クルタ計算機',
    modeLabel: 'モード選択',
    modeCalc: '自由計算',
    modeLearn: '学習',
    soundOn: '操作音をオンにする',
    soundOff: '操作音をミュートにする',
    soundOnShort: '音オン',
    soundOffShort: '音オフ',
    languageLabel: '言語選択',
    result: '結果',
    resultAria: '計算結果 {value}',
    counter: '回転数',
    counterAria: '回転数 {value}',
    add: '加算 (+)',
    subtract: '減算 (−)',
    reverseUp: '反転・上',
    reverseDown: '反転・下',
  },
  dock: {
    showPanel: '操作パネルを表示',
    hidePanel: 'パネルを隠す',
    clearResult: '結果レジスタを 0 に',
    clearCounter: '回転カウンタを 0 に',
    clearAll: 'すべてクリア',
    viewSolid: '外観',
    viewXray: '透視',
    viewExploded: '分解',
    opacity: '透明度',
    shellOpacity: '外装の透明度',
    explodedAmount: '分解幅',
    explodedAmountAria: '分解度',
    resetView: '視点をリセット',
    view: '視点',
    settingInput: 'セットレバー入力',
    resetInput: '入力を0に戻す',
    digitIncrease: '{place}の位を増やす',
    digitValue: '{place}の位は {value}',
    digitDecrease: '{place}の位を減らす',
    lockTitle: '動作中は安全機構で固定されています',
    subtractTitle: 'ハンドルの引き上げで加算／減算を切り替え',
    addShort: '加算',
    subtractShort: '減算',
    reverseLever: '反転レバー',
    reverseTitle: '反転レバー：下にすると回転数の増減が反転（除算用）',
    reverseUp: '反転・上',
    reverseDown: '反転・下',
    turnCrank: 'ハンドルを回す',
    shiftUpAria: '桁を10倍へシフト',
    shiftUpTitle: '桁を左へ（×10）',
    shiftDownAria: '桁を1/10へシフト',
    shiftDownTitle: '桁を右へ（÷10）',
    clearMenu: 'クリアメニュー',
    clearLever: 'クリアレバー',
    clear: '消去',
  },
  learning: {
    showGuide: '学習ガイドを表示',
    hideGuide: 'ガイドを隠して3Dを見る',
    sheetLabel: '学習モード',
    tabHistory: '歴史',
    tabMechanism: '仕組み・実演',
    tabChallenge: '実践課題',
    tryCalc: '自由計算で試す →',
    demoRunning: '実演中…',
    add: '加算 (+)',
    subtract: '減算 (−)',
    turnOnce: '1回まわす',
    current: '現在 {value}',
    solved: ' · クリア!',
    challengeFooter: '自由計算モードへ戻って実際に回してみましょう',
    toCalc: '計算画面へ',
  },
  app: {
    hint: 'ドラッグで回転 · セットレバーと小数点マーカーをドラッグ · ハンドルをタップで計算 · クリアレバーを回すと消去',
    modelCreditPrefix: '3Dモデル:',
  },
  viewport: {
    label: 'クルタ計算機 3Dビュー',
    paused: '3D表示を一時停止中',
    restoring: 'グラフィックコンテキストを復元しています。ページを再読み込みすると戻ります。',
  },
} as const;
