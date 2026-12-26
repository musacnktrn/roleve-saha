import UIKit
import RoomPlan
import ARKit
import CoreMotion
import AVFoundation

enum CaptureMethod { case room, mesh }

final class CaptureController: UIViewController {
    let request: ScanRequest
    private let method: CaptureMethod
    private let report: (Payload) -> Void
    private let preview = UIView()
    private let status = UILabel()
    private let tips = UILabel()
    private let altitude = UIButton(type:.system)
    private let pause = UIButton(type:.system)
    private let finish = UIButton(type:.system)
    private let cancel = UIButton(type:.system)
    private let altimeter = CMAltimeter()
    private var relativeHeight: Double?
    private var roomView: RoomCaptureView?
    private var sceneView: ARSCNView?
    private var session: ARSession? { roomView?.captureSession.arSession ?? sceneView?.session }
    private var configuration: ARWorldTrackingConfiguration?
    private var timer: Timer?
    private var timeout: DispatchWorkItem?
    private var partial: CapturedRoom?
    private var lastAnchors = [ARMeshAnchor]()
    private var wireRoot = SCNNode()
    private var sample = FrameSampler()
    private var locked = false
    private var paused = false
    private var ending = false
    private var delivered = false
    private var trackLoss = 0
    private var start = Date()
    private var wasTracking = false
    private var currentTick = 0
    private var task: UIBackgroundTaskIdentifier = .invalid
    private let green = UIColor(red:0,green:0.37,blue:0.32,alpha:1)

    init(request: ScanRequest, method: CaptureMethod, report: @escaping (Payload) -> Void) {
        self.request = request
        self.method = method
        self.report = report
        super.init(nibName:nil,bundle:nil)
        modalPresentationStyle = .fullScreen
        isModalInPresentation = true
    }
    required init?(coder: NSCoder) { fatalError("Storyboard yok") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red:0.035,green:0.11,blue:0.13,alpha:1)
        let title = UILabel()
        title.font = .preferredFont(forTextStyle:.headline)
        title.numberOfLines = 2
        title.textColor = .white
        title.text = request.name + "   ·   " + (method == .room ? "Oda" : "Yüzey ağı")
        title.adjustsFontForContentSizeCategory = true
        setup(cancel,"Vazgeç",#selector(abandon))
        setup(altitude,"Bağıl kotu izle",#selector(startAltitude))
        setup(pause,method == .room ? "Modeli gizle" : "Duraklat",#selector(togglePause))
        setup(finish,"Kaydet",#selector(save),prominent:true)
        altitude.isHidden = !CMAltimeter.isRelativeAltitudeAvailable()
        let head = UIStackView(arrangedSubviews:[title,cancel])
        head.alignment = .center
        head.spacing = 10
        title.setContentCompressionResistancePriority(.defaultLow,for:.horizontal)
        let buttons = UIStackView(arrangedSubviews:[pause,finish])
        buttons.distribution = .fillEqually
        buttons.spacing = 8
        status.text = "Kamera hazırlanıyor"
        tips.text = "Telefonu yavaşça hareket ettir."
        for label in [status,tips] {
            label.font = .preferredFont(forTextStyle:.subheadline)
            label.textColor = .white
            label.adjustsFontForContentSizeCategory = true
            label.numberOfLines = 3
        }
        status.textColor = UIColor(red:0.63,green:0.97,blue:0.87,alpha:1)
        let stack = UIStackView(arrangedSubviews:[head,preview,status,tips,altitude,buttons])
        stack.spacing = 9
        stack.axis = .vertical
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let guide = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo:guide.topAnchor, constant:4),
            stack.leadingAnchor.constraint(equalTo:guide.leadingAnchor,constant:14),
            stack.trailingAnchor.constraint(equalTo:guide.trailingAnchor,constant:-14),
            stack.bottomAnchor.constraint(equalTo:guide.bottomAnchor,constant:-10)
        ])
        let height = preview.heightAnchor.constraint(greaterThanOrEqualToConstant:160)
        height.priority = .defaultHigh
        height.isActive = true
        preview.layer.cornerRadius = 18
        preview.clipsToBounds = true
        switch method {
        case .room:
            let r = RoomCaptureView(frame:preview.bounds)
            r.autoresizingMask = [.flexibleWidth,.flexibleHeight]
            r.delegate = self
            r.captureSession.delegate = self
            r.isModelEnabled = true
            roomView = r
            preview.addSubview(r)
        case .mesh:
            let s = ARSCNView(frame:preview.bounds)
            s.autoresizingMask = [.flexibleWidth,.flexibleHeight]
            s.delegate = self
            s.scene = SCNScene()
            s.scene.rootNode.addChildNode(wireRoot)
            s.preferredFramesPerSecond = 30
            sceneView = s
            preview.addSubview(s)
        }
        NotificationCenter.default.addObserver(self,selector:#selector(interrupted),
                                                name:UIApplication.didEnterBackgroundNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(hot),
                                                name:ProcessInfo.thermalStateDidChangeNotification,object:nil)
    }

    private func setup(_ b: UIButton, _ text: String, _ action: Selector, prominent: Bool = false) {
        var style = UIButton.Configuration.filled()
        style.baseBackgroundColor = prominent ? green : UIColor.white.withAlphaComponent(0.12)
        style.baseForegroundColor = .white
        style.cornerStyle = .large
        style.title = text
        style.contentInsets = NSDirectionalEdgeInsets(top:9,leading:11,bottom:9,trailing:11)
        b.configuration = style
        b.heightAnchor.constraint(greaterThanOrEqualToConstant:48).isActive = true
        b.addTarget(self,action:action,for:.touchUpInside)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !locked else { return }
        locked = true
        start = Date()
        if let room = roomView {
            room.captureSession.run(configuration:RoomCaptureSession.Configuration())
        } else if let scene = sceneView {
            let conf = ARWorldTrackingConfiguration()
            conf.worldAlignment = .gravity
            conf.sceneReconstruction = .mesh
            conf.frameSemantics = [.sceneDepth]
            configuration = conf
            scene.session.run(conf, options:[.resetTracking,.removeExistingAnchors])
        }
        finish.isEnabled = false
        timer = Timer.scheduledTimer(timeInterval:0.25,target:self,selector:#selector(update),userInfo:nil,repeats:true)
    }

    @objc private func startAltitude() {
        guard !ending, CMAltimeter.isRelativeAltitudeAvailable() else { return }
        if relativeHeight != nil {
            altimeter.stopRelativeAltitudeUpdates()
            altitude.configuration?.title = "Bağıl kotu izle"
            relativeHeight = nil
            return
        }
        altitude.configuration?.title = "Barometre bekleniyor"
        altitude.isEnabled = false
        altimeter.startRelativeAltitudeUpdates(to:.main) { [weak self] data,error in
            let reading = error == nil ? data?.relativeAltitude.doubleValue : nil
            DispatchQueue.main.async {
                guard let self, !self.ending else { return }
                self.altitude.isEnabled = true
                guard let value = reading, value.isFinite else {
                    self.altitude.configuration?.title = "Kot alınamadı · Yeniden dene"
                    self.relativeHeight = nil
                    self.altimeter.stopRelativeAltitudeUpdates()
                    return
                }
                self.relativeHeight = value
                self.altitude.configuration?.title = String(format:"Yaklaşık %+.2f m · Kapat",locale:Locale(identifier:"tr_TR"),value)
            }
        }
    }

    @objc private func update() {
        guard !ending, !paused else { return }
        guard let frame = session?.currentFrame else {
            if -start.timeIntervalSinceNow > 15 {
                status.text = "Kamera karesi bekleniyor"
                tips.text = "İzni ve ortamı denetle. Gerekirse çekimi yeniden başlat."
            }
            return
        }
        let thermal = ProcessInfo.processInfo.thermalState
        if thermal == .critical { hot(); return }
        currentTick += 1
        let elapsed = Int(-start.timeIntervalSinceNow)
        guard case .normal = frame.camera.trackingState else {
            if wasTracking { trackLoss += 1 }
            wasTracking = false
            status.text = "İzleme bekliyor · Örnek alımı durdu"
            tips.text = "Yavaşla ve son gördüğün sabit köşeye geri dön."
            finish.isEnabled = method == .mesh && !lastAnchors.isEmpty && sample.witness.verifiedCount > 0
            return
        }
        wasTracking = true
        let warm = thermal == .serious
        if method == .mesh {
            if warm && !currentTick.isMultiple(of:3) { return }
            sample.read(frame)
            let list = frame.anchors.compactMap { $0 as? ARMeshAnchor }
            if !list.isEmpty { lastAnchors = list }
            if currentTick.isMultiple(of:4) && !warm, let scene = sceneView {
                let next = SCNNode()
                for anchor in lastAnchors.prefix(160) {
                    if let mesh = MeshReader(anchor) { next.addChildNode(mesh.wire()) }
                }
                wireRoot.removeFromParentNode()
                scene.scene.rootNode.addChildNode(next)
                wireRoot = next
            }
            wireRoot.isHidden = warm
            let n = sample.witness.verifiedCount
            status.text = "\(elapsed) sn · \(n) çok açılı hücre · Ham ağ önizlemesi"
            tips.text = warm ? "Telefon sıcak. Ağı gizledik. Parçayı kaydet ve ara ver." : sample.coverageHint
            finish.isEnabled = n > 0 && !lastAnchors.isEmpty
        } else {
            status.text = "\(elapsed) sn · \(partial?.walls.count ?? 0) duvar · Parametrik oda"
            tips.text = warm ? "Telefon sıcak. Odayı kaydet ve ara ver." : "Duvar köşelerini ve açıklıkları sırayla göster. Bir sonraki odayı ayrı kaydet."
            finish.isEnabled = true
        }
    }

    @objc private func togglePause() {
        if let room = roomView {
            room.isModelEnabled.toggle()
            pause.configuration?.title = room.isModelEnabled ? "Modeli gizle" : "Modeli aç"
            return
        }
        guard let conf = configuration, let scene = sceneView else { return }
        paused.toggle()
        if paused {
            scene.session.pause()
            status.text = "Tarama duraklatıldı"
            tips.text = "Yerini koru. Konum değiştireceksen önce bu parçayı kaydet."
            pause.configuration?.title = "Devam et"
        } else {
            // The same session keeps its existing world map. New samples wait for normal tracking.
            scene.session.run(conf,options:[])
            pause.configuration?.title = "Duraklat"
            status.text = "Konum geri aranıyor"
        }
    }

    @objc private func hot() {
        if ProcessInfo.processInfo.thermalState == .critical { interrupted() }
    }

    @objc private func interrupted() {
        guard !ending, !delivered else { return }
        task = UIApplication.shared.beginBackgroundTask(withName:"Eşik çekim sonu") { [weak self] in
            self?.endTask()
        }
        if method == .room {
            shutdown()
            if let partial {
                var draft = RoomSurvey.make(partial,request:request)
                draft.meta["interrupted"] = true
                complete(draft)
            } else { fail("Kesinti öncesi geçerli bir oda alınamadı. Yeniden tara.") }
        } else {
            finalizeMesh(interrupted:true)
        }
    }

    private func endTask() {
        if task != .invalid {
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
    }

    @objc private func abandon() {
        guard !ending else { return }
        let sheet = UIAlertController(title:"Çekim bırakılsın mı?",message:"Bu parçadaki kaydedilmemiş yüzeyler silinir. Önceki parçalar korunur.",preferredStyle:.alert)
        sheet.addAction(UIAlertAction(title:"Çekime dön",style:.cancel))
        sheet.addAction(UIAlertAction(title:"Vazgeç",style:.destructive) { [weak self] _ in
            self?.send(["type":"cancel"])
        })
        present(sheet,animated:true)
    }

    @objc private func save() {
        guard !ending else { return }
        if let room = roomView {
            beginEnd()
            let delayed = DispatchWorkItem { [weak self] in
                guard let self, !self.delivered else { return }
                if let partial = self.partial {
                    var draft = RoomSurvey.make(partial,request:self.request)
                    draft.meta["unprocessed"] = true
                    self.complete(draft)
                } else { self.fail("Oda işlenemedi. Yeniden tara.") }
            }
            timeout = delayed
            DispatchQueue.main.asyncAfter(deadline:.now()+25,execute:delayed)
            room.captureSession.stop()
        } else { finalizeMesh(interrupted:false) }
    }

    private func beginEnd() {
        ending = true
        timer?.invalidate()
        timer = nil
        altimeter.stopRelativeAltitudeUpdates()
        [finish,cancel,pause,altitude].forEach { $0.isEnabled = false }
        status.text = "Parça işleniyor"
        tips.text = "Görülmeyen yüzeyler boş bırakılır."
    }
    private func shutdown() {
        beginEnd()
        timeout?.cancel()
        roomView?.captureSession.delegate = nil
        roomView?.delegate = nil
        if !delivered { roomView?.captureSession.stop() }
        sceneView?.session.pause()
        sceneView?.delegate = nil
    }
    private func finalizeMesh(interrupted: Bool) {
        guard !ending else { return }
        beginEnd()
        sceneView?.session.pause()
        let anchors = lastAnchors
        let sampler = sample
        let req = request
        DispatchQueue.global(qos:.userInitiated).async { [weak self] in
            var s = MeshSurvey.make(request:req,anchors:anchors,sampler:sampler)
            s.meta["interrupted"] = interrupted
            let snapshot = s
            DispatchQueue.main.async { [weak self] in self?.complete(snapshot) }
        }
    }
    private func complete(_ survey: Survey) {
        var s = survey
        s.meta["trackingInterruptions"] = trackLoss
        s.meta["seconds"] = -start.timeIntervalSinceNow
        if let relativeHeight { s.meta["relativeBarometerM"] = relativeHeight }
        do { send(["type":"scan","scan":try s.payload()]) }
        catch { fail(error.localizedDescription) }
    }
    private func fail(_ message: String) { send(["type":"error","message":message]) }
    private func send(_ payload: Payload) {
        guard !delivered else { return }
        let wasEnding = ending
        delivered = true
        if !wasEnding { roomView?.captureSession.stop() }
        shutdown()
        report(payload)
        endTask()
    }
}

extension CaptureController: ARSCNViewDelegate {
    nonisolated func sessionWasInterrupted(_ session: ARSession) {
        DispatchQueue.main.async { [weak self] in self?.interrupted() }
    }
    nonisolated func session(_ session: ARSession, didFailWithError error: Error) {
        DispatchQueue.main.async { [weak self] in
            guard let self, !self.ending else { return }
            if !self.lastAnchors.isEmpty { self.interrupted() }
            else { self.fail("Kamera takibi kesildi. İzni ve ortamı denetle.") }
        }
    }
}

extension CaptureController: RoomCaptureSessionDelegate, RoomCaptureViewDelegate {
    nonisolated func captureSession(_ session: RoomCaptureSession, didUpdate room: CapturedRoom) {
        DispatchQueue.main.async { [weak self] in
            guard let self, !self.ending else { return }
            self.partial = room
        }
    }
    nonisolated func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool {
        guard error == nil else {
            DispatchQueue.main.async { [weak self] in self?.fail("Oda kaydı kesildi. Bu bölümü yeniden tara.") }
            return false
        }
        return true
    }
    nonisolated func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
        DispatchQueue.main.async { [weak self] in
            guard let self, !self.delivered else { return }
            guard error == nil else { self.fail("Oda modeli işlenemedi. Daha küçük bir parça tara."); return }
            self.complete(RoomSurvey.make(processedResult,request:self.request))
        }
    }
}
