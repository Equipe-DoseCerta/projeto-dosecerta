package com.dosecerta

import android.content.Context
import android.content.SharedPreferences
import android.util.Log

/**
 * 🔇 GERENCIADOR DE MEDICAMENTOS SILENCIADOS
 * 
 * Sincroniza o estado de silenciamento entre React Native (AsyncStorage)
 * e o sistema nativo de alarmes (SharedPreferences).
 * 
 * ⚠️ CRITICAL: Este manager DEVE ser thread-safe pois é acessado
 * tanto do React Native quanto do AlarmReceiver (threads diferentes)
 */
object SilencedMedicationsManager {
    
    private const val TAG = "SilencedManager"
    private const val PREFS_NAME = "silenced_medications"
    private const val KEY_SILENCED_IDS = "silenced_ids"
    
    // 🔥 CACHE EM MEMÓRIA para acesso ultra-rápido
    @Volatile
    private var cachedSilencedIds: Set<String>? = null
    
    /**
     * ✅ Verifica se um medicamento está silenciado
     * 🔥 USA CACHE para performance máxima
     */
    @Synchronized
    fun isMedicationSilenced(context: Context, medicamentoId: Int): Boolean {
        return try {
            // 1️⃣ Tenta usar o cache primeiro
            var silencedIds = cachedSilencedIds
            
            // 2️⃣ Se cache está vazio, carrega do SharedPreferences
            if (silencedIds == null) {
                val prefs = getPrefs(context)
                silencedIds = prefs.getStringSet(KEY_SILENCED_IDS, emptySet()) ?: emptySet()
                cachedSilencedIds = silencedIds
                Log.d(TAG, "📥 Cache carregado: ${silencedIds.size} medicamentos silenciados")
            }
            
            val isSilenced = silencedIds.contains(medicamentoId.toString())
            
            Log.d(TAG, "🔍 Verificando ID $medicamentoId: ${if (isSilenced) "🔇 SILENCIADO" else "✅ ATIVO"}")
            Log.d(TAG, "📋 IDs silenciados: $silencedIds")
            
            isSilenced
        } catch (e: Exception) {
            Log.e(TAG, "❌ Erro ao verificar silenciamento: ${e.message}", e)
            false
        }
    }
    
    /**
     * 🔇 Adiciona um medicamento à lista de silenciados
     */
    @Synchronized
    fun silenceMedication(context: Context, medicamentoId: Int) {
        try {
            val prefs = getPrefs(context)
            val currentSet = prefs.getStringSet(KEY_SILENCED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
            
            currentSet.add(medicamentoId.toString())
            
            // 1️⃣ Salva no SharedPreferences
            prefs.edit()
                .putStringSet(KEY_SILENCED_IDS, currentSet)
                .commit() // 🔥 USAR COMMIT (SÍNCRONO) ao invés de apply
            
            // 2️⃣ Atualiza cache
            cachedSilencedIds = currentSet.toSet()
            
            Log.d(TAG, "✅ Medicamento $medicamentoId SILENCIADO no nativo")
            Log.d(TAG, "📋 Lista atualizada: ${cachedSilencedIds}")
        } catch (e: Exception) {
            Log.e(TAG, "❌ Erro ao silenciar medicamento: ${e.message}", e)
        }
    }
    
    /**
     * 🔔 Remove um medicamento da lista de silenciados
     */
    @Synchronized
    fun unsilenceMedication(context: Context, medicamentoId: Int) {
        try {
            val prefs = getPrefs(context)
            val currentSet = prefs.getStringSet(KEY_SILENCED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
            
            currentSet.remove(medicamentoId.toString())
            
            // 1️⃣ Salva no SharedPreferences
            prefs.edit()
                .putStringSet(KEY_SILENCED_IDS, currentSet)
                .commit() // 🔥 USAR COMMIT (SÍNCRONO)
            
            // 2️⃣ Atualiza cache
            cachedSilencedIds = currentSet.toSet()
            
            Log.d(TAG, "✅ Medicamento $medicamentoId REATIVADO no nativo")
            Log.d(TAG, "📋 Lista atualizada: ${cachedSilencedIds}")
        } catch (e: Exception) {
            Log.e(TAG, "❌ Erro ao reativar medicamento: ${e.message}", e)
        }
    }
    
    /**
     * 📋 Lista todos os IDs silenciados
     */
    @Synchronized
    fun getAllSilencedIds(context: Context): Set<String> {
        return try {
            if (cachedSilencedIds != null) {
                cachedSilencedIds!!
            } else {
                val prefs = getPrefs(context)
                val ids = prefs.getStringSet(KEY_SILENCED_IDS, emptySet()) ?: emptySet()
                cachedSilencedIds = ids
                ids
            }
        } catch (e: Exception) {
            Log.e(TAG, "❌ Erro ao listar silenciados: ${e.message}", e)
            emptySet()
        }
    }
    
    /**
     * 🔄 Sincroniza a lista de silenciados do AsyncStorage (React Native)
     * Deve ser chamado quando o app inicializa
     */
    @Synchronized
    fun syncFromAsyncStorage(context: Context, silencedIds: List<Int>) {
        try {
            val prefs = getPrefs(context)
            val stringSet = silencedIds.map { it.toString() }.toSet()
            
            // 1️⃣ Salva no SharedPreferences
            prefs.edit()
                .putStringSet(KEY_SILENCED_IDS, stringSet)
                .commit() // 🔥 USAR COMMIT (SÍNCRONO)
            
            // 2️⃣ Atualiza cache
            cachedSilencedIds = stringSet
            
            Log.d(TAG, "✅ Sincronização concluída: ${silencedIds.size} medicamentos silenciados")
            Log.d(TAG, "📋 IDs: $silencedIds")
        } catch (e: Exception) {
            Log.e(TAG, "❌ Erro na sincronização: ${e.message}", e)
        }
    }
    
    /**
     * 🧹 Limpa todos os silenciamentos (útil para debug)
     */
    @Synchronized
    fun clearAll(context: Context) {
        try {
            val prefs = getPrefs(context)
            prefs.edit()
                .remove(KEY_SILENCED_IDS)
                .commit() // 🔥 USAR COMMIT (SÍNCRONO)
            
            cachedSilencedIds = emptySet()
            
            Log.d(TAG, "🧹 Todos os silenciamentos foram limpos")
        } catch (e: Exception) {
            Log.e(TAG, "❌ Erro ao limpar: ${e.message}", e)
        }
    }
    
    /**
     * 🔄 Força recarga do cache (útil após sincronização)
     */
    @Synchronized
    fun reloadCache(context: Context) {
        try {
            val prefs = getPrefs(context)
            cachedSilencedIds = prefs.getStringSet(KEY_SILENCED_IDS, emptySet()) ?: emptySet()
            Log.d(TAG, "🔄 Cache recarregado: ${cachedSilencedIds?.size ?: 0} IDs")
        } catch (e: Exception) {
            Log.e(TAG, "❌ Erro ao recarregar cache: ${e.message}", e)
        }
    }
    
    private fun getPrefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }
}