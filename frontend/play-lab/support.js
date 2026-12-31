import {assets,posterPath} from '../src/studio/catalog.js'
import {alertMedia} from '../src/overlay/daydream.js'
import {preview} from './config.js'
export {tiers} from './tipAlerts.js'
export {quote} from './tipRules.js'
export {contributed,startGoal,openingGoal,settleTip} from './tipLedger.js'

const config=preview.support
export const prize=config.prize
export const currency=n=>'$'+n.toLocaleString('en-US',{maximumFractionDigits:2})
export const title=id=>assets[id].title
export const poster=id=>posterPath(id,'donation')
export const video=id=>alertMedia(id,{subVolume:config.volume,stretcherVolume:config.volume},false,true,'donation')
