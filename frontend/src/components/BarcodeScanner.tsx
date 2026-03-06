/**
 * BarcodeScanner component
 *
 * Uses the native BarcodeDetector API (Chrome/Edge/Android WebView) to scan
 * barcodes from the camera. Falls back to a UPC text input if not supported.
 *
 * When a barcode is detected, looks up the product in Kroger and calls onResult.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import { Camera, Loader2, X, KeyboardIcon } from 'lucide-react'
import { apiClient } from '../api/client'

export interface KrogerProduct {
  product_id?: string
  name?: string
  brand?: string
  price?: number
  upc?: string
  image_url?: string
  size?: string
  nutrition?: {
    calories?: number
    serving_size?: string
    protein_g?: number
    carbs_g?: number
    fat_g?: number
  }
}

interface BarcodeScannerProps {
  onResult: (product: KrogerProduct, upc: string) => void
  onClose: () => void
}

// Check for BarcodeDetector support
const hasBarcodeDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window

export default function BarcodeScanner({ onResult, onClose }: BarcodeScannerProps) {
  const [mode, setMode] = useState<'camera' | 'manual'>(hasBarcodeDetector ? 'camera' : 'manual')
  const [scanning, setScanning] = useState(false)
  const [looking, setLooking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [manualUpc, setManualUpc] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectorRef = useRef<unknown>(null)
  const animFrameRef = useRef<number>(0)
  const lastDetectedRef = useRef<string | null>(null)

  const lookupUpc = useCallback(async (upc: string) => {
    if (looking) return
    setLooking(true)
    setError(null)
    try {
      const res = await apiClient.get('/kroger/products/barcode', { params: { upc } })
      if (res.data.found) {
        onResult(res.data.product, upc)
      } else {
        setError(`No Kroger product found for barcode ${upc}`)
        lastDetectedRef.current = null // Allow re-scan
      }
    } catch {
      setError('Failed to look up product. Check your connection.')
      lastDetectedRef.current = null
    } finally {
      setLooking(false)
    }
  }, [looking, onResult])

  const startCamera = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      // @ts-expect-error BarcodeDetector not in TS lib yet
      const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'] })
      detectorRef.current = detector
      setScanning(true)
    } catch (e) {
      setError('Camera access denied. Use manual entry instead.')
      setMode('manual')
    }
  }, [])

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(animFrameRef.current)
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    detectorRef.current = null
    setScanning(false)
  }, [])

  // Scan loop using requestAnimationFrame
  useEffect(() => {
    if (!scanning || !detectorRef.current || !videoRef.current) return

    const detect = async () => {
      if (!detectorRef.current || !videoRef.current || videoRef.current.readyState < 2) {
        animFrameRef.current = requestAnimationFrame(detect)
        return
      }
      try {
        // @ts-expect-error BarcodeDetector not in TS lib
        const barcodes = await detectorRef.current.detect(videoRef.current)
        if (barcodes.length > 0) {
          const upc = barcodes[0].rawValue
          if (upc !== lastDetectedRef.current) {
            lastDetectedRef.current = upc
            stopCamera()
            await lookupUpc(upc)
            return
          }
        }
      } catch {
        // Ignore detection errors
      }
      animFrameRef.current = requestAnimationFrame(detect)
    }

    animFrameRef.current = requestAnimationFrame(detect)
    return () => cancelAnimationFrame(animFrameRef.current)
  }, [scanning, stopCamera, lookupUpc])

  // Start camera when mode = camera
  useEffect(() => {
    if (mode === 'camera') {
      startCamera()
    }
    return () => { if (mode === 'camera') stopCamera() }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(animFrameRef.current)
      streamRef.current?.getTracks().forEach(t => t.stop())
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-white w-full sm:w-[440px] rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Scan Barcode</h2>
          <div className="flex items-center gap-2">
            {hasBarcodeDetector && (
              <button
                onClick={() => setMode(mode === 'camera' ? 'manual' : 'camera')}
                className="text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1 px-2 py-1 rounded-md hover:bg-gray-100"
              >
                {mode === 'camera' ? <KeyboardIcon size={12} /> : <Camera size={12} />}
                {mode === 'camera' ? 'Type UPC' : 'Use Camera'}
              </button>
            )}
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Camera view */}
        {mode === 'camera' && (
          <div className="relative bg-black" style={{ aspectRatio: '4/3' }}>
            <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            {/* Scan crosshair overlay */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-56 h-32 border-2 border-white/80 rounded-lg shadow-lg">
                <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-white rounded-tl-lg" />
                <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-white rounded-tr-lg" />
                <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-white rounded-bl-lg" />
                <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-white rounded-br-lg" />
              </div>
            </div>
            {looking && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Loader2 size={32} className="animate-spin text-white" />
              </div>
            )}
          </div>
        )}

        {/* Manual UPC entry */}
        {mode === 'manual' && (
          <div className="p-4">
            <p className="text-sm text-gray-500 mb-3">Enter the UPC barcode number manually:</p>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                className="input flex-1 font-mono"
                placeholder="e.g., 0024096150000"
                value={manualUpc}
                onChange={(e) => setManualUpc(e.target.value.replace(/[^0-9]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && manualUpc && lookupUpc(manualUpc)}
                autoFocus
              />
              <button
                onClick={() => manualUpc && lookupUpc(manualUpc)}
                disabled={!manualUpc || looking}
                className="btn-primary px-4"
              >
                {looking ? <Loader2 size={14} className="animate-spin" /> : 'Look up'}
              </button>
            </div>
          </div>
        )}

        {/* Status / error */}
        <div className="px-4 pb-4">
          {error && (
            <p className="text-sm text-red-600 mt-2">{error}</p>
          )}
          {mode === 'camera' && !error && (
            <p className="text-xs text-gray-400 text-center mt-2">
              Point camera at barcode — will detect automatically
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
