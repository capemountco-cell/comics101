import PhotosUI
import SwiftUI

/// "Customize her" (/settings): her photos, how close new looks stay to them, her name, look,
/// body and vibe.
struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// In the Customize her tab: a row that opens Discover's filters ("Who you see in Discover").
    var onDiscoverFilters: (() -> Void)?

    init(onDiscoverFilters: (() -> Void)? = nil) {
        self.onDiscoverFilters = onDiscoverFilters
    }

    @State private var draft = Persona.default
    @State private var saved = Customization(persona: .default, portraits: [])
    @State private var portraits: [String] = []
    @State private var preview: [String]?
    @State private var newOnes: Set<Int> = []
    @State private var creating = false
    @State private var progress = PhotoProgressState()
    @State private var error: String?
    @State private var notice: String?
    @State private var busy = false
    @State private var replaceIndex: Int?
    @State private var showReplace = false
    @State private var pickerItems: [PhotosPickerItem] = []
    @State private var pickerForReplace = false
    @State private var showPicker = false
    @State private var showCamera = false
    @State private var confirmReset = false
    @State private var loaded = false

    private static let defaultRefs = ["ref-3", "ref-4"]

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                VStack(alignment: .leading, spacing: 32) {
                    if let onDiscoverFilters {
                        Button(action: onDiscoverFilters) {
                            HStack {
                                Text("Who you see in Discover").font(.system(size: 15, weight: .medium))
                                Spacer()
                                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.5))
                            }
                            .foregroundStyle(.white).padding(.horizontal, 16).frame(height: 56)
                            .background(Theme.button, in: RoundedRectangle(cornerRadius: 16))
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.border))
                        }
                        .buttonStyle(.plain)
                    }
                    photosSection
                    closenessSection
                    nameField
                    section("HER LOOK", keys: [.age, .ethnicity, .eyes, .hairStyle, .hairColor])
                    section("HER BODY", keys: [.body, .bust, .butt, .tattoos])
                    section("HER VIBE", keys: [.personality, .relationship])
                    Button { confirmReset = true } label: {
                        Label("Reset to the original Elena", systemImage: "arrow.counterclockwise")
                            .font(.system(size: 15, weight: .medium)).foregroundStyle(.white.opacity(0.7))
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 20)
                .padding(.bottom, 160)
                .frame(maxWidth: 576)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(Theme.background)
        .safeAreaInset(edge: .bottom) { footer }
        .overlay(alignment: .bottom) {
            if let notice {
                Label(notice, systemImage: "checkmark").font(.system(size: 14, weight: .semibold)).foregroundStyle(.black)
                    .padding(.horizontal, 16).padding(.vertical, 10).background(.white, in: Capsule())
                    .padding(.bottom, 120).transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.2), value: notice)
        .toolbar(.hidden, for: .navigationBar)
        .onAppear(perform: load)
        .photosPicker(isPresented: $showPicker, selection: $pickerItems, maxSelectionCount: pickerForReplace ? 1 : 3, matching: .images)
        .onChange(of: pickerItems) { _, items in
            guard !items.isEmpty else { return }
            let replacing = pickerForReplace ? replaceIndex : nil
            pickerItems = []
            Task { await addPhotos(items, replacing: replacing) }
        }
        .fullScreenCover(isPresented: $showCamera) {
            CameraPicker { image in
                showCamera = false
                if let image { insert([ImageWork.encode(image)].compactMap { $0 }, replacing: replaceIndex) }
            }
            .ignoresSafeArea()
        }
        .glassSheet(isPresented: $showReplace) {
            replaceSheet
        }
        .alert("Reset to the original Elena?", isPresented: $confirmReset) {
            Button("Reset", role: .destructive) { model.saveCustomization(nil); dismiss() }
            Button("Cancel", role: .cancel) {}
        }
        .task { await model.refreshWallet() }
    }

    // MARK: Header

    private var header: some View {
        HStack(spacing: 12) {
            Button { dismiss() } label: {
                Image(systemName: "arrow.left").font(.system(size: 17, weight: .medium)).foregroundStyle(.white)
                    .frame(width: 44, height: 44).background(Theme.button, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Theme.border))
            }
            .accessibilityLabel("Back to chat")
            Text("Customize her").font(.system(size: 18, weight: .semibold))
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .background(.ultraThinMaterial)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.divider).frame(height: 1) }
    }

    // MARK: Photos

    private var shown: [String] { preview ?? portraits }
    private var portraitsChanged: Bool { portraits != saved.portraits }
    private var defaultBase64: [String] { Self.defaultRefs.compactMap { Bundled.image($0).flatMap(ImageWork.encode) } }

    private var photosSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Her photos").font(.system(size: 18, weight: .semibold))
                    Text("\(displayed.count) of 3 · \(photoSubtitle)").font(.system(size: 13)).foregroundStyle(.white.opacity(0.6))
                }
                Spacer()
                if portraitsChanged && preview == nil {
                    Button("Undo") { portraits = saved.portraits; newOnes = [] }
                        .font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
                        .padding(.horizontal, 14).frame(height: 36)
                        .overlay(Capsule().stroke(Theme.chipBorder))
                } else {
                    Button { pickerForReplace = false; replaceIndex = nil; showPicker = true } label: {
                        Label(busy ? "Adding…" : "Upload", systemImage: "square.and.arrow.up")
                            .font(.system(size: 14, weight: .semibold)).foregroundStyle(.black)
                            .padding(.horizontal, 14).frame(height: 36).background(.white, in: Capsule())
                    }
                    .disabled(busy || creating)
                }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                ForEach(Array(displayed.enumerated()), id: \.offset) { i, img in
                    photoCard(img, index: i)
                }
                if displayed.count < 3 && !creating && preview == nil {
                    Button { pickerForReplace = false; replaceIndex = nil; showPicker = true } label: {
                        VStack(spacing: 8) {
                            Image(systemName: "plus").font(.system(size: 18, weight: .semibold)).foregroundStyle(.black)
                                .frame(width: 40, height: 40).background(.white, in: RoundedRectangle(cornerRadius: 12))
                            Text("Add photo").font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.8))
                        }
                        .frame(maxWidth: .infinity, minHeight: 168)
                        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(style: StrokeStyle(lineWidth: 1.5, dash: [6, 4])).foregroundStyle(.white.opacity(0.35)))
                    }
                    .buttonStyle(PressStyle())
                }
            }
            Text(photoHelp).font(.system(size: 13)).foregroundStyle(.white.opacity(0.55))
        }
    }

    /// What the grid shows: the preview, the edited photos, or her default photos.
    private var displayed: [UIImage] {
        if let preview { return preview.compactMap(ImageWork.decode) }
        if portraits.isEmpty { return Self.defaultRefs.compactMap(Bundled.image) }
        return portraits.compactMap(ImageWork.decode)
    }

    private var photoSubtitle: String {
        if preview != nil { return "her new look" }
        if !newOnes.isEmpty { return "\(newOnes.count) new, not saved yet" }
        if displayed.count < 3 { return "add one more for a better likeness" }
        return "tap one to replace it"
    }

    private var photoHelp: String {
        if preview != nil { return "Her new look. Use it, or try again for different portraits." }
        if !newOnes.isEmpty { return "Save to use the new photos. Set her look below to match them, like hair colour and eyes." }
        return "Every photo she sends is based on these. Use AI-generated images, not photos of real people. A clear face and upper body work best."
    }

    private func photoCard(_ img: UIImage, index: Int) -> some View {
        Button {
            guard preview == nil, !creating else { return }
            replaceIndex = index
            showReplace = true
        } label: {
            Color(hex: 0x2A2420)
                .frame(height: 168)
                .overlay { Image(uiImage: img).resizable().scaledToFill() }
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(newOnes.contains(index) && preview == nil ? .white : .clear, lineWidth: 2).padding(-2))
                .overlay(alignment: .topLeading) {
                    if newOnes.contains(index) && preview == nil {
                        Text("NEW").font(.system(size: 11, weight: .bold)).foregroundStyle(.black)
                            .padding(.horizontal, 7).padding(.vertical, 2).background(.white, in: Capsule()).padding(8)
                    }
                }
                .overlay(alignment: .bottom) {
                    if preview == nil && !creating {
                        Label("Replace", systemImage: "arrow.clockwise").font(.system(size: 12, weight: .medium)).foregroundStyle(.white)
                            .padding(.horizontal, 10).frame(height: 32)
                            .background(.black.opacity(0.6), in: Capsule())
                            .overlay(Capsule().stroke(.white.opacity(0.2)))
                            .padding(8)
                    }
                }
        }
        .buttonStyle(PressStyle())
    }

    private var replaceSheet: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                if let i = replaceIndex, displayed.indices.contains(i) {
                    Image(uiImage: displayed[i]).resizable().scaledToFill().frame(width: 56, height: 72).clipShape(RoundedRectangle(cornerRadius: 10))
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text("Replace photo \((replaceIndex ?? 0) + 1)").font(.system(size: 18, weight: .semibold))
                    Text("Pick a new photo to put in its place.").font(.system(size: 14)).foregroundStyle(.white.opacity(0.6))
                }
            }
            .padding(.trailing, 44)
            PrimaryButton(title: "Choose from photos", icon: "photo") {
                showReplace = false
                pickerForReplace = true
                Task { try? await Task.sleep(for: .milliseconds(450)); showPicker = true }
            }
            SecondaryButton(title: "Take a photo", icon: "camera") {
                showReplace = false
                Task { try? await Task.sleep(for: .milliseconds(450)); showCamera = true }
            }
            SecondaryButton(title: "Remove this photo", icon: "trash", tint: Theme.errorText) {
                if let i = replaceIndex { remove(i) }
                replaceIndex = nil
                showReplace = false
            }
            Button("Cancel") { replaceIndex = nil; showReplace = false }.font(.system(size: 15)).foregroundStyle(.white.opacity(0.6))
                .frame(maxWidth: .infinity, minHeight: 44)
        }
    }

    private func editable() -> [String] {
        if let preview { return preview }
        if !portraits.isEmpty { return portraits }
        return defaultBase64
    }

    private func addPhotos(_ items: [PhotosPickerItem], replacing: Int?) async {
        busy = true
        defer { busy = false; pickerForReplace = false }
        var encoded: [String] = []
        for item in items {
            if let data = try? await item.loadTransferable(type: Data.self), let img = UIImage(data: data), let b64 = ImageWork.encode(img) {
                encoded.append(b64)
            }
        }
        if encoded.isEmpty { error = "Couldn't read that photo. Try a JPEG or PNG."; return }
        insert(encoded, replacing: replacing)
        replaceIndex = nil
    }

    private func insert(_ encoded: [String], replacing: Int?) {
        guard !encoded.isEmpty else { return }
        var list = editable()
        preview = nil
        error = nil
        if let i = replacing, list.indices.contains(i) {
            list[i] = encoded[0]
            newOnes.insert(i)
            flash("Photo \(i + 1) replaced")
        } else {
            var replacedFrom = 0
            for b in encoded {
                if list.count < 3 {
                    list.append(b)
                    newOnes.insert(list.count - 1)
                } else {
                    list[replacedFrom] = b
                    newOnes.insert(replacedFrom)
                    replacedFrom += 1
                }
            }
            flash(encoded.count == 1 ? (replacedFrom > 0 ? "Photo 1 replaced" : "Photo added") : "\(encoded.count) photos added")
        }
        portraits = Array(list.prefix(3))
        replaceIndex = nil
    }

    private func remove(_ i: Int) {
        var list = editable()
        guard list.indices.contains(i) else { return }
        list.remove(at: i)
        portraits = list
        newOnes = Set(newOnes.filter { $0 != i }.map { $0 > i ? $0 - 1 : $0 })
        flash("Photo \(i + 1) removed")
    }

    private func flash(_ text: String) {
        notice = text
        Task {
            try? await Task.sleep(for: .milliseconds(2200))
            if notice == text { notice = nil }
        }
    }

    // MARK: Closeness

    private var closenessSection: some View {
        let all = Closeness.allCases
        let idx = Binding<Double>(
            get: { Double(all.firstIndex(of: model.closeness) ?? 1) },
            set: { model.closeness = all[Int($0.rounded())] })
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("How close to her photos").font(.system(size: 18, weight: .semibold))
                Spacer()
                Text(model.closeness.label).font(.system(size: 14, weight: .medium)).foregroundStyle(.white.opacity(0.8))
            }
            Slider(value: idx, in: 0...2, step: 1).tint(.white)
            HStack {
                ForEach(all, id: \.self) { c in
                    Button(c.label) { model.closeness = c }
                        .font(.system(size: 13, weight: model.closeness == c ? .semibold : .regular))
                        .foregroundStyle(model.closeness == c ? .white : .white.opacity(0.5))
                    if c != all.last { Spacer() }
                }
            }
            Text("\(model.closeness.hint) Used when you create her new look.").font(.system(size: 13)).foregroundStyle(.white.opacity(0.55))
        }
    }

    // MARK: Name and chips

    private var nameField: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Name").font(.system(size: 18, weight: .semibold))
            TextField("Elena", text: $draft.name)
                .onChange(of: draft.name) { _, v in if v.count > 20 { draft.name = String(v.prefix(20)) } }
                .frame(height: 24)
                .inputStyle()
        }
    }

    private func section(_ title: String, keys: [PersonaKey]) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(title).font(.system(size: 12, weight: .medium)).tracking(3).foregroundStyle(.white.opacity(0.5))
            ForEach(keys, id: \.self) { key in
                VStack(alignment: .leading, spacing: 10) {
                    Text(key.label).font(.system(size: 15, weight: .semibold))
                    FlowLayout(spacing: 8) {
                        ForEach(key.options) { o in chip(key, o) }
                    }
                }
            }
        }
    }

    private func chip(_ key: PersonaKey, _ o: PersonaOption) -> some View {
        let on = draft[key] == o.id
        let swatch = key == .hairColor ? PersonaCatalog.hairSwatch[o.id] : key == .eyes ? PersonaCatalog.eyeSwatch[o.id] : nil
        return Button {
            draft[key] = o.id
            preview = nil
        } label: {
            HStack(spacing: 8) {
                if let swatch { Circle().fill(Color(hex: swatch)).frame(width: 16, height: 16).overlay(Circle().stroke(.white.opacity(0.25))) }
                Text(o.label).font(.system(size: 14, weight: .medium))
            }
            .foregroundStyle(on ? .black : .white)
            .padding(.horizontal, 16).frame(minHeight: 44)
            .background(on ? Color.white : Theme.card, in: Capsule())
            .overlay(Capsule().stroke(on ? .clear : Theme.chipBorder))
        }
        .buttonStyle(PressStyle())
    }

    // MARK: Footer

    private var lookChanged: Bool { PersonaKey.lookKeys.contains { draft[$0] != saved.persona[$0] } }
    private var otherChanged: Bool {
        draft.name != saved.persona.name || draft[.personality] != saved.persona[.personality] || draft[.relationship] != saved.persona[.relationship]
    }

    private var footer: some View {
        VStack(spacing: 10) {
            if let error { Text(error).font(.system(size: 14)).foregroundStyle(Theme.errorText) }
            if creating {
                PhotoProgressView(progress: progress, name: model.herName, label: "Creating her new look…", fullWidth: true)
            } else if let preview {
                HStack(spacing: 10) {
                    SecondaryButton(title: "Try again") { Task { await createLook() } }
                    PrimaryButton(title: "Use this look") {
                        model.saveCustomization(Customization(persona: cleaned, portraits: preview))
                        dismiss()
                    }
                }
            } else if portraitsChanged {
                PrimaryButton(title: "Save her photos") {
                    model.saveCustomization(Customization(persona: cleaned, portraits: portraits))
                    saved = model.contents.customization ?? saved
                    newOnes = []
                    flash("Saved")
                }
            } else if lookChanged {
                PrimaryButton(title: "Create her new look\(model.wallet.enabled ? " · \(model.wallet.prices.look) coins" : "")", icon: "sparkles") {
                    Task { await createLook() }
                }
            } else {
                PrimaryButton(title: otherChanged ? "Save" : "No changes", enabled: otherChanged) {
                    model.saveCustomization(Customization(persona: cleaned, portraits: saved.portraits))
                    dismiss()
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 8)
        .background(.ultraThinMaterial)
    }

    private var cleaned: Persona {
        var p = draft
        p.name = Persona.cleanName(p.name)
        if p.name.isEmpty { p.name = Companion.defaultName }
        return p
    }

    private func load() {
        guard !loaded else { return }
        loaded = true
        saved = model.contents.customization ?? Customization(persona: .default, portraits: [])
        draft = saved.persona
        portraits = saved.portraits
    }

    private func createLook() async {
        error = nil
        creating = true
        let ethnicityChanged = draft[.ethnicity] != saved.persona[.ethnicity]
        progress = PhotoProgressState(expectMs: ethnicityChanged || model.closeness == .full ? 60000 : 30000)
        defer { creating = false }
        let body: [String: Any] = [
            "persona": jsonObject(cleaned),
            "references": portraits,
            "basePersona": jsonObject(saved.persona),
            "closeness": model.closeness.rawValue,
            "walletId": orNull(model.wallet.walletId ?? WalletInfo.storedId),
        ]
        do {
            let stream = try await model.api.events("portrait", body)
            for try await e in stream {
                if e["type"]?.string == "portraits", let imgs = e["images"]?.array?.compactMap(\.string), !imgs.isEmpty {
                    progress.done = true
                    preview = imgs
                } else if e["type"]?.string == "error" {
                    error = e["message"]?.string ?? "Couldn't create her new look. Try again."
                }
            }
            Task { await model.refreshWallet() }
        } catch let f as HTTPFailure {
            if let n = f.needCoins {
                if let b = n.balance { model.wallet.balance = b }
                model.walletPrompt = WalletPrompt(reason: .look, cost: n.cost)
            } else {
                error = f.errorDescription ?? "Couldn't create her new look. Try again."
            }
        } catch {
            self.error = isNetworkError(error) ? "Connection dropped. Try again." : "Couldn't create her new look. Try again."
        }
    }
}

/// Photo encoding for her reference portraits: longest side ≤1024px, JPEG at 0.86, base64.
enum ImageWork {
    static func encode(_ image: UIImage) -> String? {
        let maxSide: CGFloat = 1024
        let size = image.size
        let scale = min(1, maxSide / max(size.width, size.height))
        let target = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let resized = UIGraphicsImageRenderer(size: target, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
        return resized.jpegData(compressionQuality: 0.86)?.base64EncodedString()
    }

    static func decode(_ b64: String) -> UIImage? {
        Data(base64Encoded: b64).flatMap(UIImage.init(data:))
    }
}

/// The front camera, for "Take a photo".
struct CameraPicker: UIViewControllerRepresentable {
    let onDone: (UIImage?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onDone: onDone) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        if UIImagePickerController.isSourceTypeAvailable(.camera) {
            picker.sourceType = .camera
            picker.cameraDevice = .front
        }
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let onDone: (UIImage?) -> Void
        init(onDone: @escaping (UIImage?) -> Void) { self.onDone = onDone }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            onDone(info[.originalImage] as? UIImage)
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { onDone(nil) }
    }
}
