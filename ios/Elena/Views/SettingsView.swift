import PhotosUI
import SwiftUI

/// "Customize her" (/settings): her photos, how close new looks stay to them, her name, look,
/// body and vibe.
struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    /// In the Customize her tab: a row that opens Discover's filters ("Choose your type").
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
                VStack(alignment: .leading, spacing: 12) {
                    if let onDiscoverFilters {
                        Button(action: onDiscoverFilters) {
                            HStack(spacing: 12) {
                                Image(systemName: "slider.horizontal.3").font(.system(size: 15, weight: .bold)).foregroundStyle(Light.purple)
                                    .frame(width: 34, height: 34).background(Color(hex: 0xF3EEFF), in: Circle())
                                VStack(alignment: .leading, spacing: 1) {
                                    Text("Choose your type").font(.system(size: 15, weight: .heavy))
                                    Text("Age, hair, body & personality").font(.system(size: 12, weight: .semibold)).foregroundStyle(Light.sub)
                                }
                                Spacer()
                                Image(systemName: "chevron.right").font(.system(size: 13, weight: .bold)).foregroundStyle(Light.faint)
                            }
                            .foregroundStyle(Light.ink).padding(.horizontal, 16).frame(height: 64)
                            .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                            .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
                        }
                        .buttonStyle(PressStyle(scale: 0.99))
                    }
                    photosSection.lightCard()
                    closenessSection.lightCard()
                    nameField.lightCard()
                    section("HER LOOK", keys: [.age, .ethnicity, .eyes, .hairStyle, .hairColor]).lightCard()
                    section("HER BODY", keys: [.body, .bust, .butt, .tattoos]).lightCard()
                    section("HER VIBE", keys: [.personality, .relationship]).lightCard()
                    Button { confirmReset = true } label: {
                        Label("Reset to the original Elena", systemImage: "arrow.counterclockwise")
                            .font(.system(size: 14, weight: .bold)).foregroundStyle(Light.sub)
                            .frame(maxWidth: .infinity, minHeight: 44)
                    }
                }
                .foregroundStyle(Light.ink)
                .padding(.horizontal, 16)
                .padding(.top, 6)
                .padding(.bottom, 160)
                .frame(maxWidth: 576)
                .frame(maxWidth: .infinity)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(Light.bg)
        .safeAreaInset(edge: .bottom) { footer }
        .overlay(alignment: .bottom) {
            if let notice {
                Label(notice, systemImage: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
                    .padding(.horizontal, 16).padding(.vertical, 10).background(Light.ink, in: Capsule())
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
                Image(systemName: "chevron.left").font(.system(size: 17, weight: .bold)).foregroundStyle(Light.ink)
                    .frame(width: 44, height: 44).background(.white, in: Circle())
                    .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
            }
            .accessibilityLabel("Back")
            Text("Customize her").font(.system(size: 26, weight: .heavy)).tracking(-0.4).foregroundStyle(Light.ink)
            Spacer()
        }
        .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 10)
        .background(Light.bg)
    }

    // MARK: Photos

    private var shown: [String] { preview ?? portraits }
    private var portraitsChanged: Bool { portraits != saved.portraits }
    private var defaultBase64: [String] { Self.defaultRefs.compactMap { Bundled.image($0).flatMap(ImageWork.encode) } }

    private var photosSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Her photos").font(.system(size: 17, weight: .heavy))
                    Text("\(displayed.count) of 3 · \(photoSubtitle)").font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Light.sub)
                }
                Spacer()
                if portraitsChanged && preview == nil {
                    Button("Undo") { portraits = saved.portraits; newOnes = [] }
                        .font(.system(size: 13.5, weight: .heavy)).foregroundStyle(Light.purple)
                        .padding(.horizontal, 16).frame(height: 40)
                        .background(Color(hex: 0xF3EEFF), in: Capsule())
                } else {
                    Button { pickerForReplace = false; replaceIndex = nil; showPicker = true } label: {
                        Label(busy ? "Adding…" : "Upload", systemImage: "square.and.arrow.up")
                            .font(.system(size: 13.5, weight: .heavy)).foregroundStyle(.white)
                            .padding(.horizontal, 14).frame(height: 40).background(Light.purple, in: Capsule())
                    }
                    .disabled(busy || creating)
                }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                ForEach(Array(displayed.enumerated()), id: \.offset) { i, img in
                    photoCard(img, index: i)
                }
                if displayed.count < 3 && !creating && preview == nil {
                    Button { pickerForReplace = false; replaceIndex = nil; showPicker = true } label: {
                        VStack(spacing: 8) {
                            Image(systemName: "plus").font(.system(size: 17, weight: .heavy)).foregroundStyle(.white)
                                .frame(width: 36, height: 36).background(Light.purple, in: Circle())
                            Text("Add photo").font(.system(size: 12.5, weight: .heavy)).foregroundStyle(Light.purple)
                        }
                        .frame(maxWidth: .infinity, minHeight: 148)
                        .background(Color(hex: 0xF8F6FD), in: RoundedRectangle(cornerRadius: 16))
                        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(style: StrokeStyle(lineWidth: 2, dash: [6, 4])).foregroundStyle(Color(hex: 0xCFC8E6)))
                    }
                    .buttonStyle(PressStyle())
                }
            }
            Text(photoHelp).font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Light.sub)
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
                .frame(height: 148)
                .overlay { Image(uiImage: img).resizable().scaledToFill() }
                .clipShape(RoundedRectangle(cornerRadius: 16))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(newOnes.contains(index) && preview == nil ? Light.purple : .clear, lineWidth: 2).padding(-2))
                .overlay(alignment: .topLeading) {
                    if newOnes.contains(index) && preview == nil {
                        Text("NEW").font(.system(size: 11, weight: .heavy)).foregroundStyle(.white)
                            .padding(.horizontal, 8).padding(.vertical, 3).background(Light.purple, in: Capsule()).padding(8)
                    }
                }
                .overlay(alignment: .bottom) {
                    if preview == nil && !creating {
                        Label("Replace", systemImage: "arrow.clockwise").font(.system(size: 12, weight: .heavy)).foregroundStyle(Light.ink)
                            .frame(maxWidth: .infinity).frame(height: 30)
                            .background(.white.opacity(0.95), in: Capsule())
                            .padding(6)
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
                Text("How close to her photos").font(.system(size: 15, weight: .heavy))
                Spacer()
                Text(model.closeness.label).font(.system(size: 14, weight: .heavy)).foregroundStyle(Light.purple)
            }
            Slider(value: idx, in: 0...2, step: 1).tint(Light.purple)
            HStack {
                ForEach(all, id: \.self) { c in
                    Button(c.label) { model.closeness = c }
                        .font(.system(size: 12.5, weight: model.closeness == c ? .heavy : .bold))
                        .foregroundStyle(model.closeness == c ? Light.purple : Light.sub)
                    if c != all.last { Spacer() }
                }
            }
            Text("\(model.closeness.hint) Used when you create her new look.").font(.system(size: 12.5, weight: .semibold)).foregroundStyle(Light.sub)
        }
    }

    // MARK: Name and chips

    private var nameField: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("NAME").font(.system(size: 12, weight: .heavy)).tracking(1.4).foregroundStyle(Light.sub)
            TextField("Elena", text: $draft.name)
                .onChange(of: draft.name) { _, v in if v.count > 20 { draft.name = String(v.prefix(20)) } }
                .font(.system(size: 16, weight: .bold)).foregroundStyle(Light.ink).tint(Light.purple)
                .padding(.horizontal, 14).frame(height: 48)
                .background(Color(hex: 0xF4F3F9), in: RoundedRectangle(cornerRadius: 14))
        }
    }

    private func section(_ title: String, keys: [PersonaKey]) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(title).font(.system(size: 12, weight: .heavy)).tracking(1.4).foregroundStyle(Light.sub)
            ForEach(keys, id: \.self) { key in
                VStack(alignment: .leading, spacing: 8) {
                    Text(key.label).font(.system(size: 14, weight: .heavy))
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
                if let swatch { Circle().fill(Color(hex: swatch)).frame(width: 14, height: 14).overlay(Circle().stroke(.black.opacity(0.15))) }
                Text(o.label).font(.system(size: 13.5, weight: .bold))
            }
            .foregroundStyle(on ? .white : Light.ink)
            .padding(.horizontal, 14).frame(minHeight: 40)
            .background(on ? Light.purple : Color(hex: 0xF4F3F9), in: Capsule())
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
            if let error { Text(error).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color(hex: 0xC0262D)) }
            if creating {
                PhotoProgressView(progress: progress, name: model.herName, label: "Creating her new look…", fullWidth: true)
            } else if let preview {
                HStack(spacing: 10) {
                    LightButton(title: "Try again", primary: false) { Task { await createLook() } }
                    LightButton(title: "Use this look") {
                        model.saveCustomization(Customization(persona: cleaned, portraits: preview))
                        dismiss()
                    }
                }
            } else if portraitsChanged {
                LightButton(title: "Save her photos") {
                    model.saveCustomization(Customization(persona: cleaned, portraits: portraits))
                    saved = model.contents.customization ?? saved
                    newOnes = []
                    flash("Saved")
                }
            } else if lookChanged {
                LightButton(title: "Create her new look\(model.wallet.enabled ? " · \(model.wallet.prices.look) coins" : "")", icon: "sparkles") {
                    Task { await createLook() }
                }
            } else {
                LightButton(title: otherChanged ? "Save" : "No changes", enabled: otherChanged) {
                    model.saveCustomization(Customization(persona: cleaned, portraits: saved.portraits))
                    dismiss()
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 20)
        .padding(.bottom, 8)
        .background(LinearGradient(colors: [Light.bg.opacity(0), Light.bg, Light.bg], startPoint: .top, endPoint: .bottom))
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

/// The light style's big round buttons: purple (primary) or white.
struct LightButton: View {
    let title: String
    var icon: String?
    var primary = true
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let icon { Image(systemName: icon).font(.system(size: 16, weight: .bold)) }
                Text(title).font(.system(size: 16, weight: .heavy))
            }
            .foregroundStyle(!enabled ? Light.sub : primary ? .white : Light.ink)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(!enabled ? Color(hex: 0xDCD8E8) : primary ? Light.purple : .white, in: Capsule())
            .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
        }
        .buttonStyle(PressStyle())
        .disabled(!enabled)
    }
}

private extension View {
    /// A white rounded card on the light background.
    func lightCard() -> some View {
        self.frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(.white, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .shadow(color: Color(red: 40/255, green: 20/255, blue: 90/255).opacity(0.08), radius: 4, y: 2)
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
