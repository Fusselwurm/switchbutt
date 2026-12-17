import {getConfig} from "./config";
import {newScraper} from "./scraper";
import {newWebhook} from "./webhook";

const config = getConfig();
const server = config.mode === 'scraper' ? newScraper(config) : newWebhook();
server.listen(config.port);
console.info(`SwitchButt ${config.mode} server listening on port ${config.port}`);