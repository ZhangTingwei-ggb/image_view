import { createWsiOverlay } from '../utils/wsiOverlay.js'

const overlay = createWsiOverlay(
  (data, transfer = []) => self.postMessage(data, transfer),
  (size) => new OffscreenCanvas(size, size),
)

self.onmessage = ({ data }) => overlay.receive(data)
