import { createBrowserClient } from "@supabase/ssr"
import type { Database } from "./database.types"

// Validate environment variables
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

// Check if environment variables are set
if ((!supabaseUrl || !supabaseAnonKey) && typeof window !== 'undefined') {
  console.error('Missing Supabase environment variables')
}

// Create a memoized client to avoid recreating the client on every call
let browserSupabaseClient: ReturnType<typeof createBrowserClient<Database>> | null = null

/**
 * Enhanced client creation with cross-tab session persistence
 */
export function createClientSupabaseClient() {
  // Only create the client in browser environments
  if (typeof window === 'undefined') {
    return null
  }
  
  // Double check environment variables before creating client
  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('Cannot create Supabase client: Missing environment variables')
    return null
  }
  
  try {
    // Create a new client if one doesn't exist
    if (!browserSupabaseClient) {
      browserSupabaseClient = createBrowserClient<Database>(
        supabaseUrl,
        supabaseAnonKey,
        {
          auth: {
            persistSession: true,
            storage: {
              getItem: (key: string) => {
                if (typeof window === 'undefined') return null
                try {
                  // Try localStorage first, then cookies as fallback
                  const value = localStorage.getItem(key)
                  if (value) return value
                  
                  // Fallback to cookies for cross-tab compatibility
                  const cookies = document.cookie.split(';')
                  for (const cookie of cookies) {
                    const [cookieKey, cookieValue] = cookie.trim().split('=')
                    if (cookieKey === key) {
                      return decodeURIComponent(cookieValue)
                    }
                  }
                  return null
                } catch (error) {
                  console.warn('Error getting auth storage:', error)
                  return null
                }
              },
              setItem: (key: string, value: string) => {
                if (typeof window === 'undefined') return
                try {
                  // Store in both localStorage and cookies for cross-tab persistence
                  localStorage.setItem(key, value)
                  
                  // Set cookie with proper attributes for cross-tab sharing
                  const isProduction = process.env.NODE_ENV === 'production'
                  const cookieOptions = [
                    `${key}=${encodeURIComponent(value)}`,
                    'path=/',
                    'max-age=604800', // 7 days
                    isProduction ? 'secure' : '',
                    isProduction ? 'samesite=none' : 'samesite=lax'
                  ].filter(Boolean).join('; ')
                  
                  document.cookie = cookieOptions
                } catch (error) {
                  console.warn('Error setting auth storage:', error)
                }
              },
              removeItem: (key: string) => {
                if (typeof window === 'undefined') return
                try {
                  localStorage.removeItem(key)
                  // Remove cookie
                  const isProduction = process.env.NODE_ENV === 'production'
                  const cookieOptions = [
                    `${key}=`,
                    'path=/',
                    'max-age=0',
                    isProduction ? 'secure' : '',
                    isProduction ? 'samesite=none' : 'samesite=lax'
                  ].filter(Boolean).join('; ')
                  
                  document.cookie = cookieOptions
                } catch (error) {
                  console.warn('Error removing auth storage:', error)
                }
              }
            },
            autoRefreshToken: true,
            detectSessionInUrl: true,
            flowType: 'pkce',
            debug: process.env.NODE_ENV === 'development'
          },
          global: {
            headers: {
              'X-Client-Info': 'supabase-js-cross-tab',
            },
          },
        }
      )
      
      // Add auth state change listener for cross-tab synchronization
      if (browserSupabaseClient) {
        browserSupabaseClient.auth.onAuthStateChange((event, session) => {
          console.log('Auth state changed:', event, session?.user?.id ? 'User logged in' : 'No session')
          
          // Broadcast auth changes to other tabs via storage events
          if (typeof window !== 'undefined') {
            try {
              const authEvent = {
                type: 'auth_state_change',
                event,
                timestamp: Date.now(),
                hasSession: !!session
              }
              
              // Use a temporary localStorage item to trigger storage events in other tabs
              localStorage.setItem('supabase_auth_event', JSON.stringify(authEvent))
              localStorage.removeItem('supabase_auth_event')
            } catch (error) {
              console.warn('Error broadcasting auth state:', error)
            }
          }
        })
        
        // Listen for auth state changes from other tabs
        if (typeof window !== 'undefined') {
          window.addEventListener('storage', (e) => {
            if (e.key === 'supabase_auth_event' && e.newValue) {
              try {
                const authEvent = JSON.parse(e.newValue)
                console.log('Received auth event from another tab:', authEvent.event)
                
                // If another tab signed out, refresh this tab's session
                if (authEvent.event === 'SIGNED_OUT') {
                  setTimeout(() => {
                    window.location.reload()
                  }, 100)
                }
                // If another tab signed in, refresh this tab to get the session
                else if (authEvent.event === 'SIGNED_IN') {
                  setTimeout(() => {
                    window.location.reload()
                  }, 100)
                }
              } catch (error) {
                console.warn('Error handling auth event from other tab:', error)
              }
            }
          })
        }
      }
    }
    
    return browserSupabaseClient
  } catch (error) {
    console.error('Error creating Supabase client:', error)
    return null
  }
}

// Get client Supabase instance
export function getClientSupabaseClient() {
  return createClientSupabaseClient()
}

// For direct imports - but only in browser environments
export const supabase = typeof window !== 'undefined' ? getClientSupabaseClient() : null
