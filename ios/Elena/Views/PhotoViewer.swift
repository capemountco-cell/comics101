import Photos
import SwiftUI

/// Full-screen viewer for every photo she sent: swipe between them, swipe down to close, set one
/// as her contact photo, or save it.
struct PhotoViewer: View {
    @Environment(AppModel.self) private var model
    let startIndex: Int
    let onClose: () -> Void

    @State private var index = 0
    @State private var dragY: CGFloat = 0
    @State private var saving = false

    var body: some View {
        let photos = model.photos
        ZStack {
            Color.black.opacity(1 - min(Double(dragY) / 400, 1)).ignoresSafeArea()
            TabView(selection: $index) {
                ForEach(Array(photos.enumerated()), id: \.element.id) { i, m in
                    Group {
                        if let id = m.photoId, let img = model.image(id) {
                            Image(uiImage: img).resizable().scaledToFit()
                        } else {
                            Color.clear
                        }
                    }
                    .tag(i)
                    .scaleEffect(1 - min(dragY, 300) / 1500)
                    .offset(y: dragY)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .simultaneousGesture(
                DragGesture(minimumDistance: 8)
                    .onChanged { v in
                        if abs(v.translation.height) > abs(v.translation.width), v.translation.height > 0 { dragY = v.translation.height }
                    }
                    .onEnded { _ in
                        if dragY > 120 { onClose() } else { withAnimation(.spring(duration: 0.3)) { dragY = 0 } }
                    })
            VStack {
                topBar(photos)
                Spacer()
                bottomBar(photos.count)
            }
            .padding(.horizontal, 16)
            .opacity(dragY > 0 ? 0 : 1)
        }
        .onAppear { index = min(startIndex, max(photos.count - 1, 0)) }
        .presentationBackground(.clear)
    }

    private func topBar(_ photos: [StoredMessage]) -> some View {
        let current = photos.indices.contains(index) ? photos[index].photoId : nil
        let isContact = current != nil && current == model.contents.contactPhoto
        return HStack(spacing: 8) {
            Button(action: onClose) {
                Image(systemName: "xmark").font(.system(size: 16, weight: .semibold)).foregroundStyle(.white)
                    .frame(width: 48, height: 48).background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.border))
            }
            .accessibilityLabel("Close photo")
            Spacer()
            Button { if let current, !isContact { model.setContactPhoto(current) } } label: {
                Label("Contact photo", systemImage: isContact ? "checkmark" : "person.crop.circle")
                    .font(.system(size: 14, weight: .semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 14).frame(height: 48)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.chipBorder))
            }
            Button { save(current) } label: {
                Label(saving ? "Saving…" : "Save", systemImage: "square.and.arrow.down")
                    .font(.system(size: 14, weight: .semibold)).foregroundStyle(.black)
                    .padding(.horizontal, 14).frame(height: 48)
                    .background(.white, in: RoundedRectangle(cornerRadius: 14))
            }
            .disabled(saving || current == nil)
        }
        .buttonStyle(PressStyle(scale: 0.95))
    }

    private func bottomBar(_ count: Int) -> some View {
        HStack(spacing: 12) {
            Button { withAnimation(.easeOut(duration: 0.32)) { index -= 1 } } label: {
                Image(systemName: "chevron.left").font(.system(size: 18, weight: .semibold)).foregroundStyle(.white)
                    .frame(width: 48, height: 48).background(.ultraThinMaterial, in: Circle())
            }
            .disabled(index <= 0).opacity(index <= 0 ? 0.3 : 1)
            Button(action: onClose) {
                HStack(spacing: 6) {
                    Text("Close")
                    if count > 1 { Text("\(index + 1)/\(count)").font(Theme.mono(12)).foregroundStyle(.white.opacity(0.6)) }
                }
                .font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(.ultraThinMaterial, in: Capsule())
            }
            Button { withAnimation(.easeOut(duration: 0.32)) { index += 1 } } label: {
                Image(systemName: "chevron.right").font(.system(size: 18, weight: .semibold)).foregroundStyle(.white)
                    .frame(width: 48, height: 48).background(.ultraThinMaterial, in: Circle())
            }
            .disabled(index >= count - 1).opacity(index >= count - 1 ? 0.3 : 1)
        }
        .buttonStyle(PressStyle(scale: 0.95))
        .padding(.bottom, 8)
    }

    private func save(_ id: String?) {
        guard let id, let data = model.media(id) else { return }
        saving = true
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                Task { @MainActor in saving = false; model.show("Allow Photos access to save her photo", ms: 2400) }
                return
            }
            PHPhotoLibrary.shared().performChanges({
                PHAssetCreationRequest.forAsset().addResource(with: .photo, data: data, options: nil)
            }) { ok, _ in
                Task { @MainActor in
                    saving = false
                    model.show(ok ? "Saved to Photos" : "Couldn't save the photo", ms: 2000)
                }
            }
        }
    }
}
