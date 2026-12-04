export type Language = 'ar' | 'en';

export interface Translations {
  appName: string;
  standard: string;
  scientific: string;
  history: string;
  installApp: string;
  installIOS: string;
  iosGuideTitle: string;
  iosStep1: string;
  iosStep2: string;
  close: string;
  offlineReady: string;
  offlineMode: string;
  clearHistory: string;
  exportCSV: string;
  exportTXT: string;
  noHistoryTitle: string;
  noHistorySub: string;
  copied: string;
  copyResult: string;
  insertExpr: string;
  insertResult: string;
  memoryLabel: string;
  memoryEmpty: string;
  percentOf: (pct: string, base: string) => string;
  withPlusPercent: string;
  withMinusPercent: string;
  tapToUse: string;
  fractionModeHint: string;
  errDivZero: string;
  errDomain: string;
  errOverflow: string;
  errSyntax: string;
  developedBy: string;
  sdToggleHint: string;
  themeLight: string;
  themeDark: string;
  langSwitch: string;
  photoMath: string;
  scannerTitle: string;
  scannerSubtitle: string;
  alignHint: string;
  captureAndSolve: string;
  uploadPhoto: string;
  torchOn: string;
  torchOff: string;
  recognizingText: string;
  preprocessedPreview: string;
  editEquationLabel: string;
  stepByStepTitle: string;
  finalAnswerLabel: string;
  sendToCalculator: string;
  rescanBtn: string;
  cameraUnavailable: string;
  confidenceLabel: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  ar: {
    appName: 'ProCalc PWA',
    standard: 'قياسية',
    scientific: 'علمية',
    history: 'السجل',
    installApp: 'تثبيت التطبيق',
    installIOS: 'تثبيت على iOS',
    iosGuideTitle: 'تثبيت التطبيق على iPhone / iPad',
    iosStep1: '١. اضغط على زر المشاركة (Share) في شريط متصفح Safari أسفل أو أعلى الشاشة.',
    iosStep2: '٢. مرّر للأسفل واختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).',
    close: 'إغلاق',
    offlineReady: 'جاهز أوفلاين',
    offlineMode: 'وضع أوفلاين — يعمل محلياً بالكامل',
    clearHistory: 'مسح السجل',
    exportCSV: 'تصدير CSV',
    exportTXT: 'تصدير TXT',
    noHistoryTitle: 'لا توجد عمليات حسابية بعد',
    noHistorySub: 'ستظهر العمليات المحسوبة هنا تلقائياً مع إمكانية إعادة الاستخدام أو التصدير.',
    copied: 'تم النسخ',
    copyResult: 'نسخ الناتج',
    insertExpr: 'تعديل التعبير',
    insertResult: 'استخدام الناتج',
    memoryLabel: 'الذاكرة',
    memoryEmpty: 'فارغة',
    percentOf: (pct, base) => `${pct}% من ${base}`,
    withPlusPercent: 'الإجمالي (+%)',
    withMinusPercent: 'بعد الخصم (-%)',
    tapToUse: 'اضغط للاعتماد',
    fractionModeHint: 'وضع الكسر: أدخل القيم ثم اضغط ▶ أو عملية للمتابعة',
    errDivZero: 'لا يمكن القسمة على صفر',
    errDomain: 'قيمة خارج النطاق الرياضي',
    errOverflow: 'النتيجة تتجاوز الحد المسموح',
    errSyntax: 'تعبير رياضي غير مكتمل',
    developedBy: 'Developed by Amir Lamay',
    sdToggleHint: 'تحويل بين الكسر والعشري (S⇔D)',
    themeLight: 'الوضع الفاتح',
    themeDark: 'الوضع الداكن',
    langSwitch: 'EN',
    photoMath: 'تصوير المسألة',
    scannerTitle: 'حل المسائل بالكاميرا (أوفلاين 100%)',
    scannerSubtitle: 'يعمل محلياً بالكامل على جهازك بدون إنترنت أو رفع صور',
    alignHint: 'اسحب أو عدّل إطار التركيز ليحيط بالمعادلة فقط',
    captureAndSolve: 'التقاط وحل المعادلة',
    uploadPhoto: 'اختيار من المعرض',
    torchOn: 'إطفاء الفلاش',
    torchOff: 'تشغيل الفلاش',
    recognizingText: 'جاري قراءة المعادلة محلياً...',
    preprocessedPreview: 'الصورة بعد المعالجة (Otsu)',
    editEquationLabel: 'المعادلة المقروءة (اضغط للتعديل المباشر):',
    stepByStepTitle: 'خطوات الحل التفصيلية',
    finalAnswerLabel: 'النتيجة النهائية',
    sendToCalculator: 'نقل للآلة الحاسبة',
    rescanBtn: 'تصوير مسألة أخرى',
    cameraUnavailable: 'تعذّر فتح الكاميرا المباشرة — يمكنك اختيار صورة من المعرض أو كتابة المعادلة مباشرة.',
    confidenceLabel: 'دقة القراءة',
  },
  en: {
    appName: 'ProCalc PWA',
    standard: 'Standard',
    scientific: 'Scientific',
    history: 'History',
    installApp: 'Install App',
    installIOS: 'Install on iOS',
    iosGuideTitle: 'Install on iPhone / iPad',
    iosStep1: '1. Tap the Share button in the Safari toolbar.',
    iosStep2: '2. Scroll down and tap "Add to Home Screen".',
    close: 'Close',
    offlineReady: 'Offline Ready',
    offlineMode: 'Offline Mode — Running locally',
    clearHistory: 'Clear History',
    exportCSV: 'Export CSV',
    exportTXT: 'Export TXT',
    noHistoryTitle: 'No calculations yet',
    noHistorySub: 'Completed calculations appear here automatically. Tap any entry to reuse or export.',
    copied: 'Copied',
    copyResult: 'Copy result',
    insertExpr: 'Load expression',
    insertResult: 'Use result',
    memoryLabel: 'MEM',
    memoryEmpty: 'Empty',
    percentOf: (pct, base) => `${pct}% of ${base}`,
    withPlusPercent: 'Total (+%)',
    withMinusPercent: 'Discount (-%)',
    tapToUse: 'Tap to apply',
    fractionModeHint: 'Fraction slot active: enter digits then tap ▶ or an operator',
    errDivZero: 'Cannot divide by zero',
    errDomain: 'Domain error',
    errOverflow: 'Numeric overflow',
    errSyntax: 'Invalid expression',
    developedBy: 'Developed by Amir Lamay',
    sdToggleHint: 'Toggle Fraction / Mixed / Decimal (S⇔D)',
    themeLight: 'Light Mode',
    themeDark: 'Dark Mode',
    langSwitch: 'عربي',
    photoMath: 'Photo Math',
    scannerTitle: 'Camera Math Solver (100% Offline)',
    scannerSubtitle: 'Runs locally in your browser with zero uploads or API calls',
    alignHint: 'Drag or resize the focus frame around the math problem only',
    captureAndSolve: 'Capture & Solve',
    uploadPhoto: 'From Gallery',
    torchOn: 'Torch Off',
    torchOff: 'Torch On',
    recognizingText: 'Reading equation locally...',
    preprocessedPreview: 'Processed Scan (Otsu)',
    editEquationLabel: 'Recognized Equation (tap to edit inline):',
    stepByStepTitle: 'Step-by-Step Solution',
    finalAnswerLabel: 'Final Answer',
    sendToCalculator: 'Send to Calculator',
    rescanBtn: 'Scan Another',
    cameraUnavailable: 'Live camera unavailable — pick a photo from gallery or type the equation below.',
    confidenceLabel: 'Confidence',
  },
};
