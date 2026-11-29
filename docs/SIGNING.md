# توقيع المثبتات (Authenticode)

المثبتات (`.exe` من Inno Setup) **غير موقّعة** افتراضياً، لذا يظهر تحذير SmartScreen.
الخط أنابيب التوقيع **مُعدّ مسبقاً** — يكفي توفير شهادة.

## كيف يعمل

1. `installer/build-setup.cmd` (الخطوة «=== توقيع Authenticode ===»):
   - يبحث عن `keys/code-signing.pfx` (أو المسار في `AMIN_SIGN_PFX`).
   - إن لم يوجد ولم يُضبط `AMIN_REQUIRE_SIGN=1` → تخطّي (مثبت غير موقّع، بناء ناجح).
   - إن وُجد → يوقّع `Amin-Lab-Genie-Setup-*.exe` و`…Sale…exe` بـ SHA256 + طابع زمني
     (DigiCert TSA) ويتحقق من التوقيع (`signtool verify /pa`).
2. `signtool.exe` يُؤخذ من Windows SDK (يجب أن يكون على PATH أو في `AMIN_SIGNTOOL`).
3. CI (`.github/workflows/windows-build.yml`، خطوة «Decode signing certificate»):
   - إن وُجد Secret `WINDOWS_CERT_PFX_BASE64` → يفك تشفيره إلى `keys/code-signing.pfx`
     ويضبط `AMIN_SIGN_PASSWORD` و`AMIN_REQUIRE_SIGN=1` (التوقيع becomes إلزامياً).
   - sinon → بناء غير موقّع (كما هو الآن).

## تمكين التوقيع في CI

1. احصل على شهادة **Code Signing** (OV أو EV) بصيغة PFX. للـEV يلزم توكن/HSM.
   - **SignPath.io** (مجاني للمشاريع مفتوحة المصدر — المستودع عام) — recommended.
   - Azure Trusted Signing (~10 $/شهر، لا توكن).
   - شهادة تجارية من DigiCert/Sectigo.
2. أضف Secrets في GitHub (Settings → Secrets and variables → Actions):
   - `WINDOWS_CERT_PFX_BASE64` = `base64 -w0 code-signing.pfx`
   - `AMIN_SIGN_PASSWORD` = كلمة مرور PFX
3. (اختياري) `AMIN_SIGNTOOL` إذا كان signtool في مسار غير PATH.
4. أعد تشغيل الـworkflow (push أو workflow_dispatch). المثبتات المُنتَجة ستكون موقّعة.

## توقيع محلي (اختبار)

```powershell
# 1. ضع الشهادة في keys/code-signing.pfx (أو اضبط AMIN_SIGN_PFX)
# 2. شغّل البناء (signtool من Windows SDK على PATH)
$env:AMIN_SIGN_PASSWORD = '...'
$env:AMIN_REQUIRE_SIGN  = '1'
installer\build-setup.cmd
```

أو وقّع مثبتاً مبنياً (بدون إعادة البناء):

```powershell
signtool sign /fd SHA256 /f keys/code-signing.pfx /p $env:AMIN_SIGN_PASSWORD `
  /tr http://timestamp.digicert.com /td SHA256 installer/output/Amin-Lab-Genie-Setup-1.5.4.exe
signtool verify /pa /q installer/output/Amin-Lab-Genie-Setup-1.5.4.exe
```

## ملاحظات

- توقيع **Android APK** منفصل: `android/keystore/aminlab-release.jks` (راجع `docs/TEACHER-APP.md`).
- EV (Extended Validation) هي التي تزيل تحذير SmartScreen فوراً؛ OV قد يأخذ بضعة أيام
  (SmartScreen reputation). SignPath (OV) يمنح سمعة مبكرة.
- لا ترفع PFX أو كلمة المرور إلى git — `keys/` مستثنى (`.gitignore`).
