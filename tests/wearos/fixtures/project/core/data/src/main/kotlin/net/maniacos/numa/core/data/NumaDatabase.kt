package net.maniacos.numa.core.data

import androidx.room.Database
import androidx.room.RoomDatabase

@Database(entities = [ReminderEntity::class], version = 1, exportSchema = true)
abstract class NumaDatabase : RoomDatabase() {
    companion object {
        const val NAME = "numa.db"
        fun close() = Unit
    }
}
