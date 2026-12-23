import {getConfig} from "./config";
import {newScraper} from "./scraper";
import {DeviceMeta, SwitchbotApi} from "./src/switchbot-api";
import {newWebhook} from "./webhook";

async function start(): Promise<void> {
    const config = getConfig();
    let server;
    if (config.mode === 'scraper') {
        server = newScraper(config)
    } else {
        let devices: DeviceMeta[] = []
        const statuses = new Map<string, Record<string, unknown>>()
        let pollDeviceStatus: ((device: DeviceMeta) => Promise<Record<string, unknown>>) | undefined
        if (config.token && config.secret) {
            console.info('Fetching device list from SwitchBot API')
            const switchbot = new SwitchbotApi({token: config.token, secret: config.secret})
            pollDeviceStatus = device => switchbot.getDevice<Record<string, unknown>>(device.deviceId)
            devices = await switchbot.listDevices()
            console.info(`Fetching initial status for ${devices.length} device(s) from SwitchBot API`)
            const statusResults = await Promise.allSettled(
                devices.map(device => switchbot.getDevice<Record<string, unknown>>(device.deviceId)),
            )
            statusResults.forEach((result, index) => {
                if (result.status === 'fulfilled') {
                    statuses.set(devices[index].deviceId, result.value)
                } else {
                    console.warn(`Failed to fetch initial status for SwitchBot device ${devices[index].deviceId}`, result.reason)
                }
            })
        } else {
            console.warn('No SwitchBot API credentials provided, webhook will not have any device metadata')
        }
        server = newWebhook(devices, statuses, pollDeviceStatus ? {pollDeviceStatus} : {})
    }
    server.listen(config.port);
    console.info(`SwitchButt ${config.mode} server listening on port ${config.port}`);
}

start().catch(error => {
    console.error('Failed to start SwitchButt', error)
    process.exitCode = 1
})