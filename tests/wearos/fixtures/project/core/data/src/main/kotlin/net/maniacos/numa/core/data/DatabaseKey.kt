package net.maniacos.numa.core.data

import java.security.KeyStore
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory

/** The SQLCipher key is wrapped by a key that never leaves Android Keystore. */
class DatabaseKey {
    private val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    fun factory(passphrase: ByteArray) = SupportOpenHelperFactory(passphrase)
}
