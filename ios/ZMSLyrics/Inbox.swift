import Foundation

/// 其他 App 送歌進來（iPhone／iPad 版的 Suno歌詞產生器「送到歌詞字幕編輯」）：
///   zmslyrics://import?src=http://127.0.0.1:<埠>/outbox/<代號>/
/// 對方 App 在背景短暫開著自己的小伺服器；這裡馬上把 meta.json、歌曲、卡拉OK字幕抓回來放進 inbox 資料夾，
/// 再請網頁（local.js 的 __zmsInbox）把它們匯入成一首新歌並打開。網頁還沒載入好時，網頁開機後也會自己檢查 inbox。
enum Inbox {
    static var dir: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("inbox", isDirectory: true)
    }

    struct Err: LocalizedError { let msg: String; var errorDescription: String? { msg } }

    static func receive(_ url: URL) {
        guard url.scheme == "zmslyrics", url.host == "import",
              let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              let s = q.first(where: { $0.name == "src" })?.value,
              let src = URL(string: s), src.scheme == "http", src.host == "127.0.0.1", src.path.hasPrefix("/outbox/")
        else { return }
        Task {
            do {
                let metaData = try await fetch(src.appendingPathComponent("meta.json"))
                guard let meta = try JSONSerialization.jsonObject(with: metaData) as? [String: Any] else { throw Err(msg: "送來的資料格式不對") }
                let d = dir.appendingPathComponent(UUID().uuidString, isDirectory: true)
                try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
                for f in (meta["files"] as? [String]) ?? [] where safe(f) {
                    try await fetch(src.appendingPathComponent(f)).write(to: d.appendingPathComponent(f))
                }
                try metaData.write(to: d.appendingPathComponent("meta.json"))       // 最後才寫 meta.json：有它才算收完整
                _ = try? await fetch(src.appendingPathComponent("done"))            // 告訴對方收好了（對方可以結束背景工作）
                await MainActor.run { Web.shared.view.evaluateJavaScript("window.__zmsInbox && window.__zmsInbox()") }
            } catch {
                await MainActor.run {
                    Web.shared.alert("沒有收到送來的歌曲（\(error.localizedDescription)）。\n請回到 Suno歌詞產生器，再按一次「送到歌詞字幕編輯」。")
                }
            }
        }
    }

    /// 給網頁的清單：[{id, meta}]（只列收完整的）
    static func list() -> [[String: Any]] {
        let fm = FileManager.default
        let ids = ((try? fm.contentsOfDirectory(atPath: dir.path)) ?? []).sorted()
        return ids.compactMap { id in
            guard let data = try? Data(contentsOf: dir.appendingPathComponent(id).appendingPathComponent("meta.json")),
                  let meta = try? JSONSerialization.jsonObject(with: data) else { return nil }
            return ["id": id, "meta": meta]
        }
    }

    static func remove(_ id: String) {
        guard safe(id) else { return }
        try? FileManager.default.removeItem(at: dir.appendingPathComponent(id))
    }

    static func safe(_ name: String) -> Bool {
        !name.isEmpty && !name.contains("/") && !name.contains("\\") && !name.contains("..")
    }

    private static func fetch(_ u: URL) async throws -> Data {
        var req = URLRequest(url: u, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        req.httpMethod = "GET"
        let (data, resp) = try await URLSession.shared.data(for: req)
        if let h = resp as? HTTPURLResponse, h.statusCode != 200 { throw Err(msg: "對方回應 \(h.statusCode)") }
        return data
    }
}
