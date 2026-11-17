import {DeviceMeta, SwitchbotApi, WoIOSensor} from "./src/switchbot-api";
import {Server} from "node:http";
import {getConfig} from "./config";
import {newScraper} from "./scraper";

const config = getConfig();
/*
const switchbot = new SwitchbotApi(config)
switchbot.listDevices().then((devicelist) => {
    devicelist.forEach((device: Device) => {
        switchbot.getDevice<WoIOSensor>(device.deviceId).then(status => console.log(device, status));
    });
});
*/

if (config.mode === 'scraper') {

    const hs = newScraper(config);
    hs.listen(8070);
}
