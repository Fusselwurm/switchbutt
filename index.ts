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
        if (config.token && config.secret) {
            console.info('Fetching device list from SwitchBot API')
            devices = await new SwitchbotApi({token: config.token, secret: config.secret}).listDevices()
        } else {
            console.warn('No SwitchBot API credentials provided, webhook will not have any device metadata')
        }
        server = newWebhook(devices)
    }
    server.listen(config.port);
    console.info(`SwitchButt ${config.mode} server listening on port ${config.port}`);
}

start().catch(error => {
    console.error('Failed to start SwitchButt', error)
    process.exitCode = 1
})