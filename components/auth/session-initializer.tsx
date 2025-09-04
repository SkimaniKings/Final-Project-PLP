'use client'

import { useEffect, useState } from 'react'
import { authPersistence } from '@/lib/auth/client-persistence'
import { getClientSupabaseClient } from '@/lib/supabase/client'

/**
 * Session Initializer Component
 * Ensures proper session restoration when the app loads, especially for new tabs
 */
export function SessionInitializer() {
  const [isInitialized, setIsInitialized] = useState(false)

  useEffect(() => {
    let mounted = true

    const initializeSession = async () => {
      try {
        const supabase = getClientSupabaseClient()
        if (!supabase) return

        // Check if we already have a valid session
        const { data: { session } } = await supabase.auth.getSession()
        
        if (!session) {
          // No session found, try to restore from localStorage
          const restored = await authPersistence.forceSessionCheck()
          if (restored) {
            console.log('Session restored from localStorage for new tab')
          }
        } else {
          // We have a session, ensure it's stored for cross-tab sync
          authPersistence.storeSession(session)
        }

        // Listen for auth state changes and update localStorage
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
          if (!mounted) return

          switch (event) {
            case 'SIGNED_IN':
              if (session) {
                authPersistence.storeSession(session)
                console.log('Session stored after sign in')
              }
              break
            case 'SIGNED_OUT':
              authPersistence.clearStoredSession()
              console.log('Session cleared after sign out')
              break
            case 'TOKEN_REFRESHED':
              if (session) {
                authPersistence.storeSession(session)
                console.log('Session updated after token refresh')
              }
              break
          }
        })

        if (mounted) {
          setIsInitialized(true)
        }

        // Cleanup subscription on unmount
        return () => {
          subscription.unsubscribe()
        }
      } catch (error) {
        console.error('Error initializing session:', error)
        if (mounted) {
          setIsInitialized(true)
        }
      }
    }

    initializeSession()

    return () => {
      mounted = false
    }
  }, [])

  // This component doesn't render anything visible
  return null
}
