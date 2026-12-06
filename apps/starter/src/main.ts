import {
  CreateStartUpPageContainer,
  OsEventTypeList,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
} from '@evenrealities/even_hub_sdk'

const status = document.querySelector<HTMLParagraphElement>('#status')!
const display = { containerID: 1, containerName: 'starter' }

function displayText(taps: number) {
  return `BobbyHub is ready\n\nTap count: ${taps}\nDouble-tap to exit`
}

async function start() {
  const bridge = await waitForEvenAppBridge()
  const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer({
    containerTotalNum: 1,
    textObject: [new TextContainerProperty({
      ...display,
      xPosition: 0,
      yPosition: 0,
      width: 576,
      height: 288,
      paddingLength: 8,
      content: displayText(0),
      isEventCapture: 1,
    })],
  }))

  if (result !== 0) {
    throw new Error(`Could not create the glasses page (SDK result ${result})`)
  }

  let taps = 0
  bridge.onEvenHubEvent(({ sysEvent }) => {
    if (!sysEvent) return

    // Some hosts omit the event type when its protobuf value is zero (single tap).
    switch (sysEvent.eventType ?? OsEventTypeList.CLICK_EVENT) {
      case OsEventTypeList.CLICK_EVENT:
        taps += 1
        void bridge.textContainerUpgrade(new TextContainerUpgrade({
          ...display,
          content: displayText(taps),
        })).catch(reportError)
        break
      case OsEventTypeList.DOUBLE_CLICK_EVENT:
        void bridge.shutDownPageContainer(1).catch(reportError)
        break
    }
  })

  status.textContent = 'Ready on the glasses. Tap to count and double-tap to exit.'
  console.info('[bobbyhub] starter ready')
}

function reportError(error: unknown) {
  status.textContent = 'BobbyHub could not update the glasses display. Reload to try again.'
  console.error('[bobbyhub]', error)
}

void start().catch(reportError)
