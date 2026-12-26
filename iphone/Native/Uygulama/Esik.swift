import UIKit
import WebKit
import AVFoundation
import ARKit
import RoomPlan
import CoreMotion

@main
final class EsikDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name:"Eşik",sessionRole:session.role)
        configuration.delegateClass = EsikScene.self
        return configuration
    }
}

final class EsikScene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let win = UIWindow(windowScene:scene)
        win.rootViewController = FieldView()
        win.makeKeyAndVisible()
        window = win
    }
}

private final class Router: NSObject, WKScriptMessageHandler {
    weak var root: FieldView?
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        root?.route(message)
    }
}

final class FieldView: UIViewController, WKNavigationDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    private var page: WKWebView!
    private let url = Bundle.main.url(forResource:"Esik",withExtension:"html")
    private let pending = PendingStore(folder:URL.applicationSupportDirectory.appendingPathComponent("SahaTaslak",isDirectory:true))
    private var requesting = false
    private var expected: String?
    private var transmitting = false
    private let shareFolder = FileManager.default.temporaryDirectory.appendingPathComponent("EsikTeslim",isDirectory:true)
    private var fallback: UILabel?

    private var canMesh: Bool {
        ARWorldTrackingConfiguration.isSupported &&
        ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh) &&
        ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red:0.965,green:0.975,blue:0.96,alpha:1)
        try? FileManager.default.removeItem(at:shareFolder)
        guard let url else {
            showProblem("Uygulama sayfası eksik. Esik.html kaynağını denetle.")
            return
        }
        let router = Router()
        router.root = self
        let conf = WKWebViewConfiguration()
        conf.websiteDataStore = .default()
        conf.preferences.javaScriptCanOpenWindowsAutomatically = false
        conf.userContentController.add(router,name:"esik")
        let browser = WKWebView(frame:view.bounds,configuration:conf)
        browser.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.navigationDelegate = self
        browser.allowsLinkPreview = false
        page = browser
        NotificationCenter.default.addObserver(self,selector:#selector(becameActive),name:UIApplication.didBecomeActiveNotification,object:nil)
        view.addSubview(browser)
        // A non-persistent store would lose IndexedDB projects after quitting.
        let rule = #"[{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]"#
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier:"Esik-Yerel-v1",encodedContentRuleList:rule) { [weak self] list,_ in
            guard let self else { return }
            guard let list else {
                self.showProblem("Çevrimdışı çalışma ayarı yüklenemedi. Uygulamayı yeniden aç.")
                return
            }
            self.page.configuration.userContentController.add(list)
            self.page.loadFileURL(url,allowingReadAccessTo:url)
        }
    }

    private func showProblem(_ body: String) {
        fallback?.removeFromSuperview()
        let label = UILabel(frame:view.bounds.insetBy(dx:24,dy:24))
        label.autoresizingMask = [.flexibleWidth,.flexibleHeight]
        label.textColor = .black
        label.backgroundColor = .white
        label.font = .preferredFont(forTextStyle:.body)
        label.numberOfLines = 0
        label.text = body
        view.addSubview(label)
        fallback = label
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let local = action.request.url
        let allowed = local?.isFileURL == true && local?.standardizedFileURL.path == url?.standardizedFileURL.path
        decisionHandler(allowed && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled {
            showProblem("Yerel sayfa açılamadı. Uygulamayı yeniden başlat.")
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if let url { webView.loadFileURL(url,allowingReadAccessTo:url) }
    }

    private func deliver(_ payload: Payload) {
        guard JSONSerialization.isValidJSONObject(payload) else { return }
        // Arguments are structured data. No payload text is executable script.
        page.callAsyncJavaScript("return window.esikReceive(payload)",arguments:["payload":payload],
                                 in:nil,in:.page) { [weak self] result in
            if case .failure = result, payload["type"] as? String == "scan" {
                self?.notice("Taslak telefonda", "Kayıt sayfaya aktarılamadı. Yeniden açıp doğru projede son taslağı kurtar.")
            }
        }
    }
    private func error(_ text: String) { deliver(["type":"error","message":text]) }
    private func notice(_ title: String,_ message: String) {
        guard presentedViewController == nil else { return }
        let dialog = UIAlertController(title:title,message:message,preferredStyle:.alert)
        dialog.addAction(UIAlertAction(title:"Tamam",style:.default))
        present(dialog,animated:true)
    }

    fileprivate func route(_ message: WKScriptMessage) {
        guard message.webView === page, message.name == "esik", message.frameInfo.isMainFrame,
              let source = message.frameInfo.request.url, source.isFileURL,
              source.standardizedFileURL.path == url?.standardizedFileURL.path,
              let data = message.body as? Payload, let action = data["action"] as? String else { return }
        if action == "device" { device(); return }
        if action == "ack" {
            if let id = data["session"] as? String, expected == id {
                do { try pending.confirm(id); expected = nil; device() }
                catch { self.error("Taslak arşivden kaldırılamadı.") }
            }
            return
        }
        guard !requesting, !transmitting, presentedViewController == nil else {
            error("Önce açık işlemi tamamla."); return
        }
        switch action {
        case "scan":
            guard !pending.exists else { error(SurveyError.blocked.localizedDescription); return }
            guard let request = ScanRequest(data) else { error("Proje ve bölüm bilgilerini denetle."); return }
            guard ProcessInfo.processInfo.thermalState != .critical else {
                error("Telefon çok sıcak. Soğumasını bekle."); return
            }
            choose(request)
        case "photo":
            authorize { [weak self] in self?.photo() }
        case "share":
            share(data)
        case "recover":
            do {
                let scan = try pending.load()
                expected = scan["id"] as? String
                deliver(["type":"scan","scan":scan])
            } catch {
                self.error(pending.exists ? "Yerel taslak okunamadı. Özgün kayıt korundu." : "Bekleyen taslak bulunmuyor.")
            }
        default:
            error("Desteklenmeyen uygulama işlemi.")
        }
    }

    @objc private func becameActive() {
        guard page?.url != nil, page?.isLoading == false else { return }
        device()
    }

    private func device() {
        let uid = UIDevice.current
        let previous = uid.isBatteryMonitoringEnabled
        uid.isBatteryMonitoringEnabled = true
        let fraction = uid.batteryLevel
        uid.isBatteryMonitoringEnabled = previous
        let auth: String
        switch AVCaptureDevice.authorizationStatus(for:.video) {
        case .authorized: auth = "İzinli"
        case .notDetermined: auth = "Henüz istenmedi"
        default: auth = "Kapalı"
        }
        let thermal: String
        switch ProcessInfo.processInfo.thermalState {
        case .nominal: thermal = "Normal"
        case .fair: thermal = "Ilık"
        case .serious: thermal = "Sıcak"
        case .critical: thermal = "Kritik"
        @unknown default: thermal = "Bilinmiyor"
        }
        let info: Payload = [
            "ios":uid.systemVersion,"camera":auth,"roomPlan":RoomCaptureSession.isSupported,
            "mesh":ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh),
            "depth":ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth),
            "motion":CMMotionManager().isDeviceMotionAvailable,
            "barometer":CMAltimeter.isRelativeAltitudeAvailable(),
            "battery":fraction < 0 ? -1 : Int((fraction*100).rounded()),
            "thermal":thermal,"lowPower":ProcessInfo.processInfo.isLowPowerModeEnabled,
            "pending":pending.exists,
            "sdk":Bundle.main.object(forInfoDictionaryKey:"DTSDKName") as? String ?? "Bilinmiyor"
        ]
        deliver(["type":"device","info":info])
    }

    private func authorize(_ run: @escaping () -> Void) {
        switch AVCaptureDevice.authorizationStatus(for:.video) {
        case .authorized: run()
        case .notDetermined:
            requesting = true
            AVCaptureDevice.requestAccess(for:.video) { [weak self] ok in
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.requesting = false
                    self.device()
                    if ok { run() } else { self.cameraDenied() }
                }
            }
        default: cameraDenied()
        }
    }
    private func cameraDenied() {
        let alert = UIAlertController(title:"Kameraya izin ver",message:"Taramak için Eşik’in kamera erişimini aç. Elle ölçü ve notlar kullanılabilir.",preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"Dön",style:.cancel) { [weak self] _ in self?.deliver(["type":"cancel"]) })
        alert.addAction(UIAlertAction(title:"Ayarlar",style:.default) { [weak self] _ in
            self?.deliver(["type":"cancel"])
            if let settings = URL(string:UIApplication.openSettingsURLString) { UIApplication.shared.open(settings) }
        })
        present(alert,animated:true)
    }

    private func choose(_ request: ScanRequest) {
        let room = request.kind == "inside" && RoomCaptureSession.isSupported
        guard room || canMesh else { error("Bu çekim için gereken LiDAR veya oda taraması kullanılamıyor."); return }
        let alert = UIAlertController(title:request.name,message:"Her çekim ayrı kaydedilir. Aynı işaretleri farklı açılardan göster. Görülmeyen yüzeyler ve camlar için ayrıca doğrulama yap.",preferredStyle:.actionSheet)
        func option(_ label: String, _ method: CaptureMethod) {
            alert.addAction(UIAlertAction(title:label,style:.default) { [weak self] _ in
                DispatchQueue.main.async {
                    self?.authorize { [weak self] in self?.scan(request,method) }
                }
            })
        }
        if room { option("Odayı tara · RoomPlan",.room) }
        if canMesh { option(request.kind == "inside" ? "Ayrıntı ağı · LiDAR" : "Cepheyi tara · LiDAR",.mesh) }
        alert.addAction(UIAlertAction(title:"Vazgeç",style:.cancel) { [weak self] _ in self?.deliver(["type":"cancel"]) })
        present(alert,animated:true)
    }
    private func scan(_ request: ScanRequest, _ method: CaptureMethod) {
        let controller = CaptureController(request:request, method:method) { [weak self] payload in
            guard let self else { return }
            var response = payload
            if let result = payload["scan"] as? Payload {
                do {
                    try self.pending.write(result)
                    self.expected = request.id
                } catch {
                    response = ["type":"error","message":"Taslak yazılamadı. Telefonun boş alanını ve bekleyen parçayı denetle."]
                }
            }
            let final = response
            self.dismiss(animated:true) { self.deliver(final) }
        }
        present(controller,animated:true)
    }

    private func photo() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            error("Kamera kullanılamıyor."); return
        }
        let picker = UIImagePickerController()
        picker.delegate = self
        picker.sourceType = .camera
        picker.cameraDevice = .rear
        picker.cameraCaptureMode = .photo
        picker.modalPresentationStyle = .fullScreen
        present(picker,animated:true)
    }
    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated:true) { [weak self] in self?.deliver(["type":"cancel"]) }
    }
    func imagePickerController(_ picker: UIImagePickerController,
                               didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey:Any]) {
        let image = info[.originalImage] as? UIImage
        picker.dismiss(animated:true) { [weak self] in
            guard let self else { return }
            guard let image, image.size.width > 0, image.size.height > 0 else {
                self.error("Fotoğraf okunamadı."); return
            }
            let ratio = min(1, 2048/max(image.size.width,image.size.height))
            let size = CGSize(width:image.size.width*ratio,height:image.size.height*ratio)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            format.opaque = true
            // Redraw pixels to discard capture metadata including EXIF orientation and location.
            let clean = UIGraphicsImageRenderer(size:size,format:format).image { _ in
                image.draw(in:CGRect(origin:.zero,size:size))
            }
            guard let data = clean.jpegData(compressionQuality:0.86) else {
                self.error("Fotoğraf dönüştürülemedi."); return
            }
            self.deliver(["type":"photo","base64":data.base64EncodedString()])
        }
    }

    private func share(_ data: Payload) {
        guard let input = data["filename"] as? String, let name = ScanRequest.safeName(input),
              let encoded = data["base64"] as? String, encoded.utf8.count <= 88_000_000,
              let bytes = Data(base64Encoded:encoded), !bytes.isEmpty else {
            error("Dosya adı, türü veya boyutu paylaşım için uygun değil. Kapsamı küçült."); return
        }
        let directory = shareFolder.appendingPathComponent(UUID().uuidString,isDirectory:true)
        let item = directory.appendingPathComponent(name)
        do {
            try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true)
            try bytes.write(to:item,options:[.atomic,.completeFileProtection])
        } catch {
            try? FileManager.default.removeItem(at:directory)
            self.error("Geçici dosya yazılamadı. Boş alanı denetle."); return
        }
        transmitting = true
        let activity = UIActivityViewController(activityItems:[item],applicationActivities:nil)
        activity.completionWithItemsHandler = { [weak self] _, sent, _, failure in
            try? FileManager.default.removeItem(at:directory)
            DispatchQueue.main.async {
                guard let self else { return }
                self.transmitting = false
                if failure != nil { self.error("Paylaşım tamamlanamadı.") }
                else { self.deliver(["type":sent ? "shared" : "cancel"]) }
            }
        }
        present(activity,animated:true)
    }
}
