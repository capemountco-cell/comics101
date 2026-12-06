import AVFoundation
import Foundation
import Observation

/// A live voice call with her: the ElevenLabs Conversational AI websocket protocol (what
/// @elevenlabs/client does on the web), with the mic and speaker through AVAudioEngine.
@MainActor
@Observable
final class CallSession {
    enum Stage { case pick, connecting, live }

    var stage: Stage = .pick
    var speaking = false
    var caption = ""
    var muted = false
    var startedAt: Date?

    /// Called once when the call ends: (seconds connected, error to show or nil).
    var onEnd: ((Int, String?) -> Void)?

    private var socket: URLSessionWebSocketTask?
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private var outputRate: Double = 16000
    private var outputUlaw = false
    private var inputRate: Double = 16000
    private var pending = Data()
    private var queued = 0
    private var lastInterrupt = 0
    private var ended = false
    private var connected = false

    static func requestMic() async -> Bool {
        await AVAudioApplication.requestRecordPermission()
    }

    func start(signedUrl: String, variables: [String: String]) {
        guard let url = URL(string: signedUrl) else { finish(error: "She can't pick up right now."); return }
        ended = false
        connected = false
        stage = .connecting
        caption = ""
        let task = URLSession.shared.webSocketTask(with: url)
        socket = task
        task.resume()
        let initMsg: [String: Any] = ["type": "conversation_initiation_client_data", "dynamic_variables": variables]
        send(initMsg)
        receive()
    }

    // MARK: Websocket

    private func send(_ obj: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: obj), let s = String(data: data, encoding: .utf8) else { return }
        socket?.send(.string(s)) { _ in }
    }

    private func receive() {
        socket?.receive { [weak self] result in
            Task { @MainActor in
                guard let self, !self.ended else { return }
                switch result {
                case .success(let msg):
                    switch msg {
                    case .string(let s): self.handle(s)
                    case .data(let d): self.handle(String(decoding: d, as: UTF8.self))
                    @unknown default: break
                    }
                    self.receive()
                case .failure:
                    let code = self.socket?.closeCode ?? .invalid
                    let reason = self.socket?.closeReason.flatMap { String(data: $0, encoding: .utf8) } ?? ""
                    if code == .normalClosure && self.connected {
                        self.finish(error: nil)
                    } else {
                        self.finish(error: reason.isEmpty ? "The call dropped. Try calling again." : "The call dropped: \(reason.prefix(140))")
                    }
                }
            }
        }
    }

    private func handle(_ text: String) {
        guard let data = text.data(using: .utf8), let j = try? JSONDecoder().decode(JSONValue.self, from: data) else { return }
        switch j["type"]?.string {
        case "conversation_initiation_metadata":
            let meta = j["conversation_initiation_metadata_event"]
            let out = meta?["agent_output_audio_format"]?.string ?? "pcm_16000"
            outputUlaw = out.hasPrefix("ulaw")
            outputRate = Double(out.split(separator: "_").last.flatMap { Int($0) } ?? 16000)
            let input = meta?["user_input_audio_format"]?.string ?? "pcm_16000"
            inputRate = Double(input.split(separator: "_").last.flatMap { Int($0) } ?? 16000)
            do {
                try startAudio()
                connected = true
                startedAt = Date()
                stage = .live
            } catch {
                finish(error: "Allow the microphone to talk to her.")
            }
        case "audio":
            guard let ev = j["audio_event"], let b64 = ev["audio_base_64"]?.string, let bytes = Data(base64Encoded: b64) else { return }
            if let id = ev["event_id"]?.int, id <= lastInterrupt { return }
            play(bytes)
        case "agent_response":
            if let t = j["agent_response_event"]?["agent_response"]?.string { caption = t }
        case "interruption":
            lastInterrupt = j["interruption_event"]?["event_id"]?.int ?? lastInterrupt
            player.stop()
            queued = 0
            speaking = false
            player.play()
        case "ping":
            let ev = j["ping_event"]
            let id = ev?["event_id"]?.int ?? 0
            let delay = Double(ev?["ping_ms"]?.int ?? 0) / 1000
            Task {
                if delay > 0 { try? await Task.sleep(for: .seconds(delay)) }
                self.send(["type": "pong", "event_id": id])
            }
        default:
            break
        }
    }

    // MARK: Audio

    private func startAudio() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
        try session.setActive(true)
        let input = engine.inputNode
        try? input.setVoiceProcessingEnabled(true)
        let inFormat = input.outputFormat(forBus: 0)
        let target = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: inputRate, channels: 1, interleaved: true)!
        let conv = AVAudioConverter(from: inFormat, to: target)
        input.installTap(onBus: 0, bufferSize: 1024, format: inFormat, block: Self.tap(converter: conv, target: target) { [weak self] chunk in
            Task { @MainActor in self?.collect(chunk) }
        })
        engine.attach(player)
        let outFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: outputRate, channels: 1, interleaved: false)!
        engine.connect(player, to: engine.mainMixerNode, format: outFormat)
        engine.prepare()
        try engine.start()
        player.play()
    }

    nonisolated private static func tap(
        converter: AVAudioConverter?, target: AVAudioFormat, deliver: @escaping @Sendable (Data) -> Void
    ) -> AVAudioNodeTapBlock {
        { buffer, _ in deliver(convert(buffer, with: converter, to: target)) }
    }

    nonisolated private static func done(_ deliver: @escaping @Sendable () -> Void) -> AVAudioNodeCompletionHandler {
        { deliver() }
    }

    nonisolated private static func convert(_ buffer: AVAudioPCMBuffer, with converter: AVAudioConverter?, to format: AVAudioFormat) -> Data {
        guard let converter else { return Data() }
        let ratio = format.sampleRate / buffer.format.sampleRate
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 32
        guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return Data() }
        var fed = false
        var err: NSError?
        converter.convert(to: out, error: &err) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return buffer
        }
        guard err == nil, let ch = out.int16ChannelData else { return Data() }
        return Data(bytes: ch[0], count: Int(out.frameLength) * 2)
    }

    private func collect(_ chunk: Data) {
        guard connected, !ended else { return }
        pending.append(muted ? Data(count: chunk.count) : chunk)
        // ~100 ms per message.
        let size = Int(inputRate / 10) * 2
        while pending.count >= size {
            let piece = pending.prefix(size)
            pending.removeFirst(size)
            send(["user_audio_chunk": Data(piece).base64EncodedString()])
        }
    }

    private func play(_ bytes: Data) {
        let samples: [Float] = outputUlaw ? bytes.map { Self.ulaw($0) } : stride(from: 0, to: bytes.count - 1, by: 2).map {
            Float(Int16(bitPattern: UInt16(bytes[$0]) | UInt16(bytes[$0 + 1]) << 8)) / 32768
        }
        guard !samples.isEmpty,
            let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: outputRate, channels: 1, interleaved: false),
            let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count))
        else { return }
        buf.frameLength = AVAudioFrameCount(samples.count)
        samples.withUnsafeBufferPointer { buf.floatChannelData![0].update(from: $0.baseAddress!, count: samples.count) }
        queued += 1
        speaking = true
        player.scheduleBuffer(buf, completionHandler: Self.done { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                self.queued = max(0, self.queued - 1)
                if self.queued == 0 { self.speaking = false }
            }
        })
    }

    nonisolated static func ulaw(_ byte: UInt8) -> Float {
        let u = ~byte
        let sign = u & 0x80
        let exponent = Int((u >> 4) & 0x07)
        let mantissa = Int(u & 0x0F)
        var sample = ((mantissa << 3) + 0x84) << exponent
        sample -= 0x84
        return Float(sign != 0 ? -sample : sample) / 32768
    }

    // MARK: Ending

    func hangUp() { finish(error: nil) }

    func finish(error: String?) {
        guard !ended else { return }
        ended = true
        socket?.cancel(with: .normalClosure, reason: nil)
        socket = nil
        if engine.isRunning {
            engine.inputNode.removeTap(onBus: 0)
            player.stop()
            engine.stop()
        }
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        let seconds = startedAt.map { Int(Date().timeIntervalSince($0).rounded()) } ?? 0
        startedAt = nil
        stage = .pick
        speaking = false
        connected = false
        pending = Data()
        onEnd?(seconds, error)
    }
}
