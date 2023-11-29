import {existsSync, readFileSync} from "fs";

export interface Config {
    secret: string
    token: string
}

function getConfigFromEnv(): Config {
    return {
        secret: process.env.SWITCHBUTT_SECRET,
        token: process.env.SWITCHBUTT_TOKEN,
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
