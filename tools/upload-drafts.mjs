import {readFileSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {join,resolve} from "node:path"
import {setTimeout as delay} from "node:timers/promises"
import {createAmoRequest} from "./submit-stores.mjs"

const root = resolve(import.meta.dirname, "..")
const version = "0.6.113"
const archive = browser => readFileSync(join(root, "dist", "oled-night" + browser + "-" + version + ".zip"))
const required = name => {
  const value = process.env[name]
  if (!value) throw Error("Missing " + name)
  return value
}

async function readResponse(response, step) {
  if (!response.ok) throw Error(step + " failed with HTTP " + response.status)
  return response.json()
}

export async function uploadChrome(request = fetch) {
  const body = new URLSearchParams({
    client_id: required("CWS_CLIENT_ID"),
    client_secret: required("CWS_CLIENT_SECRET"),
    refresh_token: required("CWS_REFRESH_TOKEN"),
    grant_type: "refresh_token"
  })
  const token = await readResponse(await request("https://oauth2.googleapis.com/token", {method:"POST",body,redirect:"error"}), "Google OAuth")
  if (!token.access_token) throw Error("No Google access token")
  const item = "/v2/publishers/" + encodeURIComponent(required("CWS_PUBLISHER_ID")) + "/items/afffgalhockmjmknnaljghdneaeichbl"
  const api = "https://chromewebstore.googleapis.com"
  const headers = {Authorization:"Bearer " + token.access_token}
  const status = async () => readResponse(await request(api + item + ":fetchStatus", {headers,redirect:"error"}), "Chrome status")
  const before = await status()
  const submitted = before.submittedItemRevisionStatus
  if (submitted && submitted.state !== "CANCELLED") throw Error("Preserved existing Chrome submission")
  const channels = before.publishedItemRevisionStatus?.distributionChannels
  if (!channels?.length || channels.some(x=>x.crxVersion !== "0.6.112")) throw Error("Unexpected Chrome version")
  if (["IN_PROGRESS","UPLOAD_IN_PROGRESS"].includes(before.lastAsyncUploadState)) throw Error("Another upload in progress")
  const result = await readResponse(await request(api + "/upload" + item + ":upload", {
    headers:{...headers,"Content-Type":"application/zip"}, method:"POST", body:archive(""), redirect:"error"
  }), "Chrome upload")
  if (result.crxVersion && result.crxVersion !== version) throw Error("Unexpected Chrome upload version")
  let state = result.uploadState
  for(let i=0;i<30 && ["IN_PROGRESS","UPLOAD_IN_PROGRESS"].includes(state);i++) {
    await delay(2000)
    state = (await status()).lastAsyncUploadState
  }
  if (state !== "SUCCEEDED") throw Error("Chrome upload not confirmed")
  const after = await status()
  if (after.submittedItemRevisionStatus && after.submittedItemRevisionStatus.state !== "CANCELLED") throw Error("Chrome submission state changed")
  console.log("Chrome Web Store " + version + " upload SUCCEEDED. No review requested.")
}

export async function uploadFirefox(request = createAmoRequest({budgetMs:4500000})) {
  const previous = await request("/addons/addon/oled-night/versions/?filter=all_with_unlisted")
  if (!Array.isArray(previous.results) || previous.results.some(item=>item.version === version)) throw Error("Could not confirm a new Firefox version")
  const body = new FormData()
  body.set("channel","listed")
  body.set("upload",new Blob([archive("-firefox")],{type:"application/zip"}),"oled-night-firefox-" + version + ".zip")
  const upload = await request("/addons/upload/",{method:"POST",body})
  if (!upload.uuid) throw Error("No AMO upload receipt")
  let detail = upload
  for (let i=0;i<30 && !detail.processed;i++) {
    await delay(2000)
    detail = await request("/addons/upload/" + encodeURIComponent(upload.uuid) + "/")
  }
  if (!detail.processed || !detail.valid || detail.version !== version) throw Error("Firefox upload not validated")
  console.log("AMO " + detail.version + " upload processed and valid. No version submitted.")
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (JSON.parse(readFileSync(join(root,"manifest.json"),"utf8")).version !== version) throw Error("Unexpected version")
  if (process.argv[2] === "chrome") await uploadChrome()
  else if (process.argv[2] === "firefox") {
    required("AMO_API_KEY")
    required("AMO_API_SECRET")
    await uploadFirefox()
  } else throw Error("Choose chrome or firefox")
}
