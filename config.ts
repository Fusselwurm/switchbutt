import {existsSync, readFileSync} from "fs";

type Mode = 'scraper'|'webhook'

export interface ScraperConfig {
    secret: string
    token: string
    mode: 'scraper'
}

export interface WebhookConfig {
    mode: 'webhook'

}

export type Config = ScraperConfig|WebhookConfig

function isMode(str: string): str is Mode {
    
}

function getConfigFromEnv(): Config {
    return {
        secret: process.env.SWITCHBUTT_SECRET,
        token: process.env.SWITCHBUTT_TOKEN,
        mode: process.env.SWITCHBUTT_MODE === 'scraper'
    }
}

export function getConfig() {
    const configPath = './config.json';
    if (!existsSync(configPath)) {
        return getConfigFromEnv();
    }
    const contents = readFileSync(configPath, { encoding: 'utf8', flag: 'r' })
    return JSON.parse(contents) as Config;
}
