package dev.officebot.lan

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import java.io.IOException
import java.net.Proxy
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody

// Only this client uses the QR as its trust anchor. The IP and Bonjour
// name are routing hints and may change while the identity stays fixed.
private class OfficeTrust(val fingerprint: String) : X509TrustManager {
  fun matches(leaf: X509Certificate): Boolean {
    val digest = MessageDigest.getInstance("SHA-256").digest(leaf.encoded)
    return digest.joinToString("") { "%02x".format(it) } == fingerprint
  }

  override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
    if (chain.isEmpty() || !matches(chain[0])) throw CertificateException("Unknown office")
    chain[0].checkValidity()
  }

  override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {
    throw CertificateException("Client certificates are not supported")
  }

  override fun getAcceptedIssuers() = emptyArray<X509Certificate>()
}

class OfficeLanModule : Module() {
  private val streams = mutableMapOf<String, WebSocket>()
  private var lastClient: Pair<String, OkHttpClient>? = null

  @Synchronized
  private fun client(pin: String): OkHttpClient {
    lastClient?.let { if (it.first == pin) return it.second }
    val trust = OfficeTrust(pin)
    val context = SSLContext.getInstance("TLS")
    context.init(null, arrayOf(trust), null)
    val client = OkHttpClient.Builder()
      .sslSocketFactory(context.socketFactory, trust)
      .hostnameVerifier { _, session -> trust.matches(session.peerCertificates[0] as X509Certificate) }
      .proxy(Proxy.NO_PROXY)
      .followRedirects(false)
      .followSslRedirects(false)
      .retryOnConnectionFailure(false)
      .connectTimeout(6, TimeUnit.SECONDS)
      .callTimeout(20, TimeUnit.SECONDS)
      .readTimeout(20, TimeUnit.SECONDS)
      .build()
    lastClient = pin to client
    return client
  }

  override fun definition() = ModuleDefinition {
    Name("OfficeLan")
    Events("stream")

    AsyncFunction("post") { url: String, pin: String, body: String, token: String?, promise: Promise ->
      require(url.startsWith("https://"))
      val request = Request.Builder().url(url)
        .post(body.toRequestBody("application/json".toMediaType()))
      if (token != null) request.header("Authorization", "Bearer $token")
      client(pin).newCall(request.build()).enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) {
          promise.reject("ERR_OFFLINE", "Office unavailable", e)
        }

        override fun onResponse(call: Call, response: Response) {
          try {
            response.use {
              promise.resolve(mapOf("ok" to it.isSuccessful, "body" to it.body?.string()))
            }
          } catch (e: IOException) {
            onFailure(call, e)
          }
        }
      })
    }

    Function("open") { id: String, url: String, pin: String, token: String ->
      require(url.startsWith("wss://"))
      val request = Request.Builder().url(url).build()
      streams[id] = client(pin).newWebSocket(request, object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
          webSocket.send(token)
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
          sendEvent("stream", mapOf("id" to id, "data" to text))
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
          sendEvent("stream", mapOf("id" to id, "code" to code))
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
          sendEvent("stream", mapOf("id" to id, "code" to 1006))
        }
      })
    }

    Function("close") { id: String ->
      streams.remove(id)?.cancel()
      Unit
    }

    OnDestroy {
      streams.values.forEach { it.cancel() }
      streams.clear()
    }
  }
}
