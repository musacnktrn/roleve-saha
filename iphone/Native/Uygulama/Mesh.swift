import ARKit
import SceneKit
import UIKit
import CoreVideo

struct FrameSampler {
    var witness = DepthWitness()
    var accepted = 0
    var dropped = 0
    var frames = 0
    var darkFrames = 0
    var lastTime: TimeInterval = -1
    var firstTime: TimeInterval = -1
    var keyframes = [Payload]()
    var lastShare: Double?
    var coverageHint: String {
        if witness.capped { return "Bölüm sınırı doldu. Kaydet ve yeni parçaya geç." }
        guard let lastShare else { return "Derinlik güveni yok. Yaklaş veya açını değiştir." }
        if lastShare < 0.25 { return "Güvenilir örnek az. Işığı ve bakış yönünü değiştir." }
        if witness.verifiedCount < 12 { return "Aynı bölgeyi iki farklı açıdan göster." }
        return "Yavaş ilerle. Köşe ve girintileri ikinci açıyla doğrula."
    }

    mutating func read(_ frame: ARFrame) {
        guard case .normal = frame.camera.trackingState, frame.timestamp > lastTime else { return }
        lastTime = frame.timestamp
        lastShare = nil
        guard let scene = frame.sceneDepth, let map = scene.confidenceMap else { return }
        let depth = scene.depthMap
        let w = CVPixelBufferGetWidth(depth), h = CVPixelBufferGetHeight(depth)
        guard w > 0, h > 0, CVPixelBufferGetWidth(map) == w, CVPixelBufferGetHeight(map) == h,
              CVPixelBufferGetPixelFormatType(depth) == kCVPixelFormatType_DepthFloat32,
              CVPixelBufferGetPixelFormatType(map) == kCVPixelFormatType_OneComponent8,
              CVPixelBufferLockBaseAddress(depth, .readOnly) == kCVReturnSuccess else { return }
        defer { CVPixelBufferUnlockBaseAddress(depth,.readOnly) }
        guard CVPixelBufferLockBaseAddress(map,.readOnly) == kCVReturnSuccess else { return }
        defer { CVPixelBufferUnlockBaseAddress(map,.readOnly) }
        guard let d = CVPixelBufferGetBaseAddress(depth), let m = CVPixelBufferGetBaseAddress(map) else { return }
        let row = CVPixelBufferGetBytesPerRow(depth), mRow = CVPixelBufferGetBytesPerRow(map)
        guard row >= 4*w, mRow >= w else { return }
        let camera = frame.camera, k = camera.intrinsics, resolution = camera.imageResolution
        let factors = SIMD2<Float>(Float(w)/Float(resolution.width),Float(h)/Float(resolution.height))
        let focal = SIMD2<Float>(k.columns.0.x,k.columns.1.y)*factors
        let center = SIMD2<Float>(k.columns.2.x,k.columns.2.y)*factors
        let pose = camera.transform, origin = SurveyMath.world(.zero,pose)
        guard SurveyMath.sane(origin), focal.x > 0, focal.y > 0 else { return }
        let step = max(2, w/72)
        var used = 0, tested = 0
        for j in stride(from:frames%step,to:h,by:step) {
            for i in stride(from:(frames/step)%step,to:w,by:step) {
                tested += 1
                let confidence = m.load(fromByteOffset:j*mRow+i,as:UInt8.self)
                guard Int(confidence) == Int(ARConfidenceLevel.high.rawValue) else { continue }
                let z = d.loadUnaligned(fromByteOffset:j*row+4*i,as:Float.self)
                guard z.isFinite, z > 0.15, z < 5 else { continue }
                let p = SurveyMath.unproject(x:Float(i),y:Float(j),depth:z,f:focal,c:center,pose:pose)
                witness.observe(p,from:origin)
                used += 1
            }
        }
        if firstTime < 0 { firstTime = frame.timestamp }
        frames += 1
        accepted += used
        dropped += tested-used
        lastShare = Double(used)/Double(max(1,tested))
        if let light = frame.lightEstimate?.ambientIntensity, light < 130 { darkFrames += 1 }
        if keyframes.count < 900 {
            let rgb = frame.capturedImage
            let trail: Payload = [
                "t":frame.timestamp-firstTime,
                "camera":SurveyMath.array(origin),
                "arkitPoseColumns":(0..<4).map { i -> [Float] in
                    let c = pose[i]
                    return [c.x,c.y,c.z,c.w]
                },
                "intrinsics":[k.columns.0.x,k.columns.1.y,k.columns.2.x,k.columns.2.y],
                "rgbSize":[CVPixelBufferGetWidth(rgb),CVPixelBufferGetHeight(rgb)],
                "depthSize":[w,h],"highSamples":used,"tested":tested
            ]
            keyframes.append(trail)
        }
    }
}

struct MeshReader {
    let geometry: ARMeshGeometry
    let transform: simd_float4x4
    let strideIndex: Int
    let faceCount: Int
    init?(_ anchor: ARMeshAnchor) {
        let g = anchor.geometry
        let f = g.faces, v = g.vertices
        guard v.format == .float3, v.offset >= 0, v.stride >= 12, v.count >= 3,
              v.offset + (v.count-1)*v.stride + 12 <= v.buffer.length,
              f.indexCountPerPrimitive == 3, f.count > 0, [2,4].contains(f.bytesPerIndex),
              3*f.count*f.bytesPerIndex <= f.buffer.length else { return nil }
        geometry = g
        transform = anchor.transform
        strideIndex = f.bytesPerIndex
        faceCount = f.count
    }

    func point(_ index: Int) -> Point {
        let v = geometry.vertices
        let ptr = v.buffer.contents().advanced(by:v.offset+v.stride*index)
        let local = Point(ptr.loadUnaligned(as:Float.self),
                          ptr.loadUnaligned(fromByteOffset:4,as:Float.self),
                          ptr.loadUnaligned(fromByteOffset:8,as:Float.self))
        return SurveyMath.world(local,transform)
    }

    func indices(_ index: Int) -> [Int]? {
        let ptr = geometry.faces.buffer.contents().advanced(by:3*strideIndex*index)
        var arr = [Int]()
        for k in 0..<3 {
            let n = strideIndex == 2 ? Int(ptr.loadUnaligned(fromByteOffset:2*k,as:UInt16.self))
                : Int(ptr.loadUnaligned(fromByteOffset:4*k,as:UInt32.self))
            guard (0..<geometry.vertices.count).contains(n) else { return nil }
            arr.append(n)
        }
        return arr
    }

    @MainActor func wire() -> SCNNode {
        let v = geometry.vertices
        let source = SCNGeometrySource(buffer:v.buffer,vertexFormat:.float3,semantic:.vertex,
                                      vertexCount:v.count,dataOffset:v.offset,dataStride:v.stride)
        let data = Data(bytes:geometry.faces.buffer.contents(),count:strideIndex*3*faceCount)
        let element = SCNGeometryElement(data:data, primitiveType:.triangles,
                                          primitiveCount:faceCount,bytesPerIndex:strideIndex)
        let lines = SCNGeometry(sources:[source],elements:[element])
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = UIColor(red:0.24,green:1,blue:0.78,alpha:0.64)
        material.fillMode = .lines
        material.isDoubleSided = true
        lines.materials = [material]
        let node = SCNNode(geometry:lines)
        node.simdTransform = transform
        return node
    }
}

enum MeshSurvey {
    static func make(request: ScanRequest, anchors: [ARMeshAnchor], sampler: FrameSampler) -> Survey {
        var result = Survey(request:request,source:"ARKit")
        let readers = anchors.compactMap(MeshReader.init)
        let count = readers.reduce(0) { $0+$1.faceCount }
        let step = max(1,(count+Survey.faceLimit-1)/Survey.faceLimit)
        var inspected = 0
        for reader in readers {
            var mapping = [Int:Int]()
            var eligibility = [Int:Bool]()
            for i in stride(from:0,to:reader.faceCount,by:step) {
                if result.faces.count >= Survey.faceLimit { break }
                inspected += 1
                guard let keys = reader.indices(i) else { continue }
                let points = keys.map(reader.point)
                guard SurveyMath.valid(points[0],points[1],points[2]) else { continue }
                var qualified = true
                for j in 0...2 {
                    let key = keys[j]
                    let pass = eligibility[key] ?? sampler.witness.supports(points[j])
                    eligibility[key] = pass
                    if !pass { qualified = false; break }
                }
                guard qualified else { continue }
                var triangle = [Int]()
                for j in 0...2 {
                    let key = keys[j]
                    if mapping[key] == nil {
                        mapping[key] = result.vertices.count
                        result.vertices.append(SurveyMath.array(points[j]))
                    }
                    if let n = mapping[key] { triangle.append(n) }
                }
                result.faces.append(triangle)
            }
        }
        result.meta = ["anchors":readers.count,"rawFaces":count,"testedFaces":inspected,"sampleStep":step,
                       "frames":sampler.frames,"acceptedSamples":sampler.accepted,
                       "rejectedSamples":sampler.dropped,"trackedCells":sampler.witness.verifiedCount,
                       "gridFull":sampler.witness.capped,"trajectory":sampler.keyframes,
                       "darkFrames":sampler.darkFrames,"depthFilter":"high, two viewpoints, uncalibrated"]
        result.skipped = count-result.faces.count
        return result
    }
}
