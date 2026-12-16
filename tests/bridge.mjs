class Message {
  constructor(values) { Object.assign(this, values) }
}
export {
  Message as CreateStartUpPageContainer, Message as ImageContainerProperty,
  Message as ImageRawDataUpdate, Message as RebuildPageContainer,
  Message as TextContainerProperty, Message as TextContainerUpgrade,
}
export const ImageRawDataUpdateResult = { isSuccess: () => true }
export const StartUpPageCreateResult = { success: 0 }
export const ImuReportPace = { P100: 100 }
export const OsEventTypeList = { CLICK_EVENT: 0, IMU_DATA_REPORT: 1 }

export async function waitForEvenAppBridge() {
  return {
    createStartUpPageContainer: async () => 0,
    textContainerUpgrade: async ({ content }) => { window.hud = content; return true },
    updateImageRawData: async () => 0,
    getLocalStorage: async () => '',
    setLocalStorage: async () => true,
    imuControl: async () => true,
    onDeviceStatusChanged: () => () => {},
    onEvenHubEvent(listener) {
      window.tap = () => listener({ sysEvent: { eventType: OsEventTypeList.CLICK_EVENT } })
      window.sample = () => listener({ sysEvent: { eventType: OsEventTypeList.IMU_DATA_REPORT, imuData: { z: 1 } } })
      return () => {}
    },
  }
}
