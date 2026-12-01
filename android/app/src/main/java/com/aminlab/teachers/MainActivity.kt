package com.aminlab.teachers

import android.app.AlertDialog
import android.content.Context
import android.content.SharedPreferences
import android.os.Bundle
import android.view.KeyEvent
import android.view.Menu
import android.view.MenuItem
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var prefs: SharedPreferences
    private var isShowingOfflineDialog = false

    // Default server URL. Edit here OR change at runtime via the overflow menu "تغيير الخادم".
    private val defaultUrl = "http://10.234.91.7:3000/mobile/index.html"
    // عنوان Tailscale: يعمل من أي شبكة (بيانات الهاتف أو Wi-Fi آخر) عندما يكون Tailscale مفعّلاً على الهاتف.
    private val tailscaleUrl = "http://100.111.68.27:3000/mobile/index.html"
    private var fallbackAttempts = 0
    private var mainFrameFailed = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        setContentView(webView)

        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        val settings: WebSettings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.setGeolocationEnabled(false)
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.cacheMode = WebSettings.LOAD_DEFAULT

        webView.webViewClient = object : WebViewClient() {
            override fun onReceivedError(
                view: WebView?,
                request: android.webkit.WebResourceRequest?,
                error: android.webkit.WebResourceError?
            ) {
                if (request?.isForMainFrame != true) return
                if (tryAlternate(request?.url?.toString())) return
                mainFrameFailed = true
                // Avoid repeated dialogs while the page keeps retrying.
                if (isShowingOfflineDialog) return
                isShowingOfflineDialog = true
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("تعذّر الوصول إلى الخادم")
                    .setMessage(failureMessage())
                    .setPositiveButton("إعادة المحاولة") { _, _ ->
                        isShowingOfflineDialog = false
                        fallbackAttempts = 0
                        mainFrameFailed = false
                        webView.reload()
                    }
                    .setNeutralButton("تغيير العنوان") { _, _ ->
                        isShowingOfflineDialog = false
                        promptUrl(prefs.getString(KEY_URL, defaultUrl) ?: defaultUrl, allowCancel = true)
                    }
                    .setNegativeButton("إغلاق", null)
                    .setOnDismissListener { isShowingOfflineDialog = false }
                    .show()
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: android.webkit.WebResourceRequest?,
                errorResponse: android.webkit.WebResourceResponse?
            ) {
                if (request?.isForMainFrame != true) return
                // ردّ HTTP وصل فعلاً من الخادم: لا نبدّل العنوان، بل نعرض الخطأ.
                mainFrameFailed = true
                if (isShowingOfflineDialog) return
                isShowingOfflineDialog = true
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("تعذّر الوصول إلى الخادم")
                    .setMessage(failureMessage(errorResponse?.statusCode))
                    .setPositiveButton("إعادة المحاولة") { _, _ ->
                        isShowingOfflineDialog = false
                        fallbackAttempts = 0
                        mainFrameFailed = false
                        webView.reload()
                    }
                    .setNeutralButton("تغيير العنوان") { _, _ ->
                        isShowingOfflineDialog = false
                        promptUrl(prefs.getString(KEY_URL, defaultUrl) ?: defaultUrl, allowCancel = true)
                    }
                    .setNegativeButton("إغلاق", null)
                    .setOnDismissListener { isShowingOfflineDialog = false }
                    .show()
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: android.webkit.WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                val host = request.url?.host
                val serverHost = android.net.Uri.parse(
                    view?.url ?: prefs.getString(KEY_URL, defaultUrl) ?: defaultUrl
                ).host
                if (host == serverHost) return false
                return try {
                    startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)))
                    true
                } catch (_: Exception) {
                    false
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                if (!mainFrameFailed && url != null) {
                    prefs.edit().putString(KEY_URL, url).apply()
                    fallbackAttempts = 0
                }
            }
        }
        webView.webChromeClient = WebChromeClient()

        val url = prefs.getString(KEY_URL, null) ?: defaultUrl
        load(url)

        if (!prefs.contains(KEY_URL)) {
            promptUrl(url, allowCancel = true)
        }
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menu.add(0, MENU_CHANGE, 0, "تغيير الخادم")
        menu.add(0, MENU_DIAGNOSE, 1, "تشخيص الاتصال")
        return true
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        return when (item.itemId) {
            MENU_CHANGE -> {
                promptUrl(prefs.getString(KEY_URL, defaultUrl) ?: defaultUrl, allowCancel = true)
                true
            }
            MENU_DIAGNOSE -> {
                diagnose()
                true
            }
            else -> super.onOptionsItemSelected(item)
        }
    }

    private fun load(url: String) {
        mainFrameFailed = false
        webView.loadUrl(url)
    }

    private fun sameHost(a: String, b: String): Boolean =
        android.net.Uri.parse(a).host == android.net.Uri.parse(b).host

    /**
     * عند فشل العنوان المحفوظ يجرّب العنوان البديل مرة واحدة (المحلي ↔ Tailscale)
     * قبل إظهار نافذة الخطأ، ثم يحفظ العنوان الذي نجح.
     */
    private fun tryAlternate(currentUrl: String? = null): Boolean {
        if (fallbackAttempts >= 2) return false
        val current = currentUrl ?: webView.url?.toString() ?: return false
        val alternate = when {
            sameHost(current, defaultUrl) -> tailscaleUrl
            sameHost(current, tailscaleUrl) -> defaultUrl
            // عنوان محفوظ قديم (IP سابق مثلاً): جرّب عنوان Tailscale المعروف.
            else -> tailscaleUrl
        }
        fallbackAttempts++
        mainFrameFailed = false
        android.widget.Toast.makeText(
            this,
            "تعذّر الوصول إلى الخادم، جارٍ تجربة العنوان البديل…",
            android.widget.Toast.LENGTH_LONG
        ).show()
        load(alternate)
        return true
    }

    private fun failureMessage(status: Int? = null): String {
        val attempted = webView.url ?: prefs.getString(KEY_URL, defaultUrl) ?: defaultUrl
        val head = if (status != null) {
            "ردّ الخادم بالرمز $status."
        } else {
            "تعذّر الاتصال بالخادم بالعنوان الحالي وبالعنوان البديل."
        }
        return head +
            "\n\nتأكد أن حاسوب المكتب يعمل، وأن Tailscale مفعّل على الهاتف إن كنت خارج شبكة المكتب." +
            "\n\nالعنوان المُجرَّب:\n" + attempted
    }

    /** فحص العنوانين من الهاتف وعرض النتيجة، مع زر لتجربة الاحتياط فعلياً. */
    private fun diagnose() {
        android.widget.Toast.makeText(this, "جارٍ فحص الاتصال…", android.widget.Toast.LENGTH_SHORT).show()
        Thread {
            val report = listOf(defaultUrl, tailscaleUrl).joinToString("\n\n") { url ->
                val (ok, note) = probe(url)
                (if (ok) "✅ " else "❌ ") + url + "\n" + note
            }
            runOnUiThread {
                AlertDialog.Builder(this)
                    .setTitle("تشخيص الاتصال")
                    .setMessage(report)
                    .setPositiveButton("إغلاق", null)
                    .setNeutralButton("اختبار الاحتياط") { _, _ -> challengeFallback() }
                    .show()
            }
        }.start()
    }

    private fun probe(url: String): Pair<Boolean, String> {
        var conn: java.net.HttpURLConnection? = null
        return try {
            val started = System.currentTimeMillis()
            val c = java.net.URL(url).openConnection() as java.net.HttpURLConnection
            conn = c
            c.requestMethod = "GET"
            c.connectTimeout = 4000
            c.readTimeout = 4000
            c.instanceFollowRedirects = false
            val code = c.responseCode
            (code in 200..399) to ("HTTP $code · " + (System.currentTimeMillis() - started) + "ms")
        } catch (error: Exception) {
            false to (error.message ?: error.javaClass.simpleName)
        } finally {
            conn?.disconnect()
        }
    }

    /** يحمّل عنواناً غير متاح عمداً للتأكد من أن الانتقال التلقائي يعمل على الهاتف. */
    private fun challengeFallback() {
        AlertDialog.Builder(this)
            .setTitle("اختبار الاحتياط")
            .setMessage(
                "سيُحمَّل عنوان غير متاح عمداً، ثم يجب أن ينتقل التطبيق تلقائياً إلى العنوان البديل " +
                    "وتظهر صفحة الدخول. هل تريد المتابعة؟"
            )
            .setPositiveButton("ابدأ") { _, _ ->
                val bad = "http://127.0.0.1:9/mobile/index.html"
                fallbackAttempts = 0
                load(bad)
            }
            .setNegativeButton("إلغاء", null)
            .show()
    }

    private fun promptUrl(current: String, allowCancel: Boolean) {
        val input = EditText(this).apply { setText(current) }
        val builder = AlertDialog.Builder(this)
            .setTitle("عنوان خادم Amin-Lab")
            .setMessage("أدخل عنوان الخادم (مثال: https://lab.example.edu/mobile/index.html)")
            .setView(input)
            .setPositiveButton("حفظ") { _, _ ->
                val u = input.text.toString().trim()
                if (u.isEmpty()) return@setPositiveButton
                if (!android.util.Patterns.WEB_URL.matcher(u).matches()) {
                    android.widget.Toast.makeText(this@MainActivity, "عنوان غير صالح", android.widget.Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                prefs.edit().putString(KEY_URL, u).apply()
                fallbackAttempts = 0
                load(u)
            }
        if (allowCancel) builder.setNegativeButton("إلغاء", null)
        builder.setCancelable(allowCancel)
        builder.show()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView.canGoBack()) {
            webView.goBack()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    companion object {
        private const val PREFS = "aminlab"
        private const val KEY_URL = "server_url"
        private const val MENU_CHANGE = 1
        private const val MENU_DIAGNOSE = 2
    }
}