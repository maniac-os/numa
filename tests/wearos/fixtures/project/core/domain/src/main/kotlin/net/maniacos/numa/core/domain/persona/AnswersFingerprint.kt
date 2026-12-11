package net.maniacos.numa.core.domain.persona

import java.security.MessageDigest
import net.maniacos.numa.core.model.json.JsJson

fun answersFingerprint(profile: Map<String, Any?>): String {
    val text = JsJson.stringify(profile)
    val digest = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
}
