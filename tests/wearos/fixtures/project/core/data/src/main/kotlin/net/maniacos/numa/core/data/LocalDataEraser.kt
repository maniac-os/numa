package net.maniacos.numa.core.data

import android.content.Context

/** Consent withdrawal and memory deletion: removes every local database and preference store. */
class LocalDataEraser(private val context: Context) {
    fun eraseAll() {
        NumaDatabase.close()
        context.deleteDatabase(NumaDatabase.NAME)
        context.getSharedPreferences("numa", Context.MODE_PRIVATE).edit().clear().commit()
        context.filesDir.resolve("persona").deleteRecursively()
    }
}
