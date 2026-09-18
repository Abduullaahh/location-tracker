const { spawn } = require("child_process")
const path = require("path")
const cookieParser = require("cookie-parser")
const socketIO = require("socket.io")
const config = require("./config")
const express = require("express")
const tarkine = require("tarkine")
const http = require("http")

const app = express()
const server = http.createServer(app)
const io = new socketIO.Server(server)
const PORT = process.env.PORT || config.port
global.remoteURL

global.IO = io

app.set("view engine", "html")
app.engine("html", tarkine.renderFile)
app.use(cookieParser())
app.use(express.urlencoded({ extended: false }))
app.use(express.static(__dirname + "/public"))
app.use(express.json())

app.use("/", require("./router"))

server.listen(PORT, "0.0.0.0", () => {
    const localURL = `http://localhost:${PORT}`
    const publicURL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "")

    if (publicURL) {
        remoteURL = publicURL
        console.log(`LOCAL  : ${localURL}`)
        console.log(`REMOTE : ${remoteURL}`)
        return
    }

    remoteURL = localURL
    console.log(`LOCAL  : ${localURL}`)
    startPublicTunnel(localURL)
})

function startPublicTunnel(localURL) {
    const binName = process.platform === "win32" ? "cloudflared.exe" : "cloudflared"
    const bin = path.join(__dirname, "node_modules", "cloudflared", "bin", binName)
    console.log(`Starting Cloudflare tunnel...`)

    const child = spawn(bin, [
        "tunnel",
        "--url", localURL,
        "--protocol", "http2",
    ], {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
    })

    let resolved = false

    const onData = (chunk) => {
        const text = chunk.toString()
        process.stdout.write(text)

        const match = text.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i)
        if (match && !resolved) {
            resolved = true
            remoteURL = match[0]
            console.log(`REMOTE : ${remoteURL}`)
            console.log(`Refresh the dashboard to see the public share link.`)
        }
    }

    child.stdout.on("data", onData)
    child.stderr.on("data", onData)

    child.on("exit", (code) => {
        console.log(`Tunnel exited (code ${code}).`)
        if (resolved) {
            remoteURL = localURL
            console.log(`Old public link is dead. Requesting a new one...`)
        } else {
            console.log(`Share link is still localhost. Retrying tunnel in 5s...`)
        }
        setTimeout(() => startPublicTunnel(localURL), 5000)
    })

    child.on("error", (err) => {
        console.log(`Tunnel error: ${err.message}`)
    })
}
