'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
export default function TestSupabase() {
  const [status, setStatus] = useState('Vérification en cours...')

  useEffect(() => {
    async function testConnection() {
      const { error } = await supabase
        .from('test_connection')
        .select('*')
        .limit(1)

      if (error) {
        setStatus(`Supabase répond, mais la requête a échoué : ${error.message}`)
      } else {
        setStatus('Connexion à Supabase réussie !')
      }
    }

    testConnection()
  }, [])

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-lg rounded-xl border p-8 text-center">
        <h1 className="text-2xl font-bold mb-4">Test AFRIK’UP</h1>
      </div>
    </main>
  )
}
