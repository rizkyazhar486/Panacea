// MediaPipe reads the camera on the device, but its library also posts usage statistics to Google every minute.
// A health app should not do that, so the address is taken out of the bundle. Nothing else in the library changes.
const LOG_ADDRESS = 'https://odml.pa.googleapis.com/v1/log'

export function withoutLog(code) {
  return code.replaceAll(LOG_ADDRESS, 'data:,')
}

/** Fails the build when a new library version moved the address, so the reports cannot quietly come back. */
export function mediapipeNoLog() {
  return {
    name: 'mediapipe-no-log',
    transform(code, id) {
      if (code.includes(LOG_ADDRESS)) return { code: withoutLog(code), map: null }
      if (/@mediapipe\/tasks-vision\/vision_bundle\.\w+$/.test(id)) this.error('MediaPipe changed its usage log address. Update scripts/vite/mediapipeNoLog.mjs.')
      return null
    },
  }
}
