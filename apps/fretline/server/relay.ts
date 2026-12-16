import { handleUltimateGuitar } from './ultimate-guitar.ts'

export default {
  fetch(request: Request) {
    return handleUltimateGuitar(request, true)
  },
}
