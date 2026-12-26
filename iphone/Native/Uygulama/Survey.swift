import Foundation
import simd

typealias Point = SIMD3<Float>
typealias Payload = [String: Any]

struct ScanRequest {
    let id: String
    let kind: String
    let name: String
    let level: Int

    init?(_ values: Payload) {
        guard let id = values["session"] as? String, !id.isEmpty, id.utf8.count <= 100,
              id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || "-_".contains($0)) }),
              let kind = values["kind"] as? String, ["inside", "outside"].contains(kind),
              let level = values["level"] as? Int, (-999...999).contains(level),
              let name = values["name"] as? String,
              !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, name.utf16.count <= 160 else { return nil }
        self.id = id
        self.kind = kind
        self.level = level
        self.name = name
    }

    static func safeName(_ input: String) -> String? {
        guard !input.isEmpty, !input.hasPrefix("."), !input.contains(".."), input.utf8.count <= 160,
              input.allSatisfy({ $0.isLetter || $0.isNumber || " _.-()".contains($0) }),
              ["json","zip","pdf","txt","csv","dxf","ply","obj","stl","svg","usdz","ifc","e57","las","glb","gltf","mtl","jpg","png","esik"].contains((input as NSString).pathExtension.lowercased())
        else { return nil }
        return input
    }
}

enum SurveyError: LocalizedError {
    case empty, bad, large, blocked
    var errorDescription: String? {
        switch self {
        case .empty: return "Ölçüye uygun yüzey bulunamadı. Yakından iki açıyla tekrar tara."
        case .bad: return "Tarama verisi doğrulanamadı. Önceki parçalar korundu."
        case .large: return "Tek parça aktarma sınırı aşıldı. Daha küçük bir alan seç."
        case .blocked: return "Önce yerel taslağı kurtar. Yeni çekim eski kaydın üzerine yazılmaz."
        }
    }
}

enum SurveyMath {
    static func sane(_ p: Point) -> Bool {
        p.x.isFinite && p.y.isFinite && p.z.isFinite && simd_length_squared(p) < 1e10
    }
    static func world(_ p: Point, _ transform: simd_float4x4) -> Point {
        let q = transform * SIMD4<Float>(p, 1)
        return Point(q.x, -q.z, q.y)
    }
    static func array(_ p: Point) -> [Float] { [p.x, p.y, p.z] }

    // ARKit image coordinates go right and down. Camera space looks along -Z.
    static func unproject(x: Float, y: Float, depth: Float, f: SIMD2<Float>,
                          c: SIMD2<Float>, pose: simd_float4x4) -> Point {
        let q = (SIMD2<Float>(x, y) - c) * depth / f
        return world(Point(q.x, -q.y, -depth), pose)
    }
    static func valid(_ a: Point, _ b: Point, _ c: Point) -> Bool {
        sane(a) && sane(b) && sane(c) && simd_length_squared(simd_cross(b-a, c-a)) > 1e-12
    }

    // Ear clipping avoids spanning the missing corner of an L-shaped floor.
    static func triangles(_ p: [Point]) -> [[Int]] {
        guard (3...512).contains(p.count), p.allSatisfy(sane) else { return [] }
        var n = Point.zero
        for i in p.indices { n += simd_cross(p[i]-p[0], p[(i+1)%p.count]-p[0]) }
        guard simd_length_squared(n) > 1e-12 else { return [] }
        let normal = simd_normalize(n)
        guard p.allSatisfy({ abs(simd_dot($0-p[0], normal)) < 0.003 }) else { return [] }
        var loop = Array(p.indices), result = [[Int]]()
        func cross(_ a: Int, _ b: Int, _ c: Int) -> Float {
            simd_dot(simd_cross(p[b]-p[a], p[c]-p[a]), normal)
        }
        while loop.count > 3 {
            var found = false
            for i in loop.indices {
                let a = loop[(i+loop.count-1)%loop.count], b = loop[i], c = loop[(i+1)%loop.count]
                guard cross(a,b,c) > 0.000001 else { continue }
                let occupied = loop.contains { j in
                    j != a && j != b && j != c && cross(a,b,j) >= -1e-6 &&
                        cross(b,c,j) >= -1e-6 && cross(c,a,j) >= -1e-6
                }
                if !occupied {
                    result.append([a,b,c])
                    loop.remove(at:i)
                    found = true
                    break
                }
            }
            if !found { return [] }
        }
        guard cross(loop[0],loop[1],loop[2]) > 1e-6 else { return [] }
        result.append(loop)
        return result
    }
}

// A forward-only quality filter. A confidence class is never a metric error estimate.
struct DepthWitness {
    struct Sample {
        var point: Point
        let camera: Point
        var verified: Bool
    }
    private var cells = [SIMD3<Int32>:Sample]()
    var verifiedCount = 0
    var capped = false
    let limit: Int
    init(limit: Int = 120_000) { self.limit = limit }
    private func key(_ p: Point) -> SIMD3<Int32> {
        SIMD3<Int32>((p * 12).rounded(.toNearestOrAwayFromZero))
    }
    mutating func observe(_ p: Point, from camera: Point) {
        guard SurveyMath.sane(p), SurveyMath.sane(camera) else { return }
        let k = key(p)
        if var old = cells[k] {
            guard !old.verified, simd_distance(old.camera, camera) >= 0.10,
                  simd_distance(old.point,p) <= 0.055 else { return }
            old.point = (old.point+p)*0.5
            old.verified = true
            verifiedCount += 1
            cells[k] = old
        } else if cells.count < limit {
            cells[k] = Sample(point:p,camera:camera,verified:false)
        } else { capped = true }
    }
    func supports(_ p: Point) -> Bool {
        guard SurveyMath.sane(p) else { return false }
        let k = key(p)
        for x in Int32(-1)...1 {
            for y in Int32(-1)...1 {
                for z in Int32(-1)...1 {
                    if let hit = cells[k &+ SIMD3<Int32>(x,y,z)], hit.verified,
                       simd_distance(hit.point,p) <= 0.075 { return true }
                }
            }
        }
        return false
    }
}

struct Survey {
    let request: ScanRequest
    let source: String
    var vertices = [[Float]]()
    var faces = [[Int]]()
    var elements = [Payload]()
    var meta = Payload()
    var skipped = 0
    static let faceLimit = 25_000

    mutating func addSurface(_ polygon: [Point], kind: String, id: String, fill: Bool) {
        var points = [Point]()
        for q in polygon {
            guard SurveyMath.sane(q) else { skipped += 1; return }
            if let prev = points.last, simd_distance(q,prev) < 0.0001 { continue }
            points.append(q)
        }
        if let a = points.first, let b = points.last, simd_distance(a,b) < 0.0001 { points.removeLast() }
        guard (3...512).contains(points.count) else { skipped += 1; return }
        let values = points.map(SurveyMath.array)
        elements.append(["id":id,"kind":kind,"points":values])
        guard fill else { return }
        let tris = SurveyMath.triangles(points)
        guard !tris.isEmpty, faces.count+tris.count <= Self.faceLimit else { skipped += 1; return }
        let offset = vertices.count
        vertices.append(contentsOf: values)
        faces.append(contentsOf: tris.map { $0.map { $0+offset } })
    }

    func payload() throws -> Payload {
        guard !vertices.isEmpty, !faces.isEmpty else { throw SurveyError.empty }
        guard faces.count <= Self.faceLimit, vertices.count <= 75_000 else { throw SurveyError.large }
        guard vertices.allSatisfy({ $0.count == 3 && $0.allSatisfy(\.isFinite) }),
              faces.allSatisfy({ $0.count == 3 && $0.allSatisfy(vertices.indices.contains) }) else { throw SurveyError.bad }
        var extra = meta
        extra["coordinateSpace"] = request.id
        extra["unit"] = "m"
        extra["axes"] = "x,-z,y"
        extra["skipped"] = skipped
        extra["created"] = ISO8601DateFormatter().string(from:Date())
        extra["independent"] = true
        let out: Payload = ["id":request.id,"kind":request.kind,"name":request.name,"level":request.level,
                            "source":source,"vertices":vertices,"faces":faces,"elements":elements,"meta":extra]
        guard JSONSerialization.isValidJSONObject(out) else { throw SurveyError.bad }
        return out
    }
}

// A pending scan survives unsuccessful delivery and never replaces another session.
struct PendingStore {
    let folder: URL
    var url: URL { folder.appendingPathComponent("bekleyen.json") }
    var exists: Bool { FileManager.default.fileExists(atPath:url.path) }
    func write(_ result: Payload) throws {
        if exists { throw SurveyError.blocked }
        try FileManager.default.createDirectory(at:folder, withIntermediateDirectories:true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var local = folder
        try local.setResourceValues(values)
        let data = try JSONSerialization.data(withJSONObject:result)
        guard data.count < 15_000_000 else { throw SurveyError.large }
        #if os(iOS)
        try data.write(to:url, options:[.atomic,.completeFileProtection])
        #else
        try data.write(to:url, options:.atomic)
        #endif
    }
    func load() throws -> Payload {
        let data = try Data(contentsOf:url)
        guard let result = try JSONSerialization.jsonObject(with:data) as? Payload,
              result["id"] is String, result["faces"] != nil, result["vertices"] != nil else { throw SurveyError.bad }
        return result
    }
    func confirm(_ id: String) throws {
        guard exists, !id.isEmpty, let stored = try load()["id"] as? String, stored == id else { return }
        try FileManager.default.removeItem(at:url)
    }
}
// Rectangles are expressed in one wall's local XY plane.
// Unsupported geometry stays as an outline instead of being silently filled.
enum WallParts {
    struct Rect {
        let left, bottom, right, top: Float
        init?(_ points: [Point]) {
            guard points.count == 4, points.allSatisfy(SurveyMath.sane),
                  let a = points.map(\.x).min(), let b = points.map(\.x).max(),
                  let c = points.map(\.y).min(), let d = points.map(\.y).max(),
                  b-a > 0.001, d-c > 0.001 else { return nil }
            for x in [a,b] {
                for y in [c,d] {
                    guard points.contains(where: { abs($0.x-x) < 0.001 && abs($0.y-y) < 0.001 })
                    else { return nil }
                }
            }
            left = a; bottom = c; right = b; top = d
        }
    }
    static func withoutHoles(outer: [Point], holes: [[Point]]) -> [[Point]]? {
        guard let frame = Rect(outer), holes.count <= 24 else { return nil }
        let openings = holes.compactMap(Rect.init)
        guard openings.count == holes.count else { return nil }
        let xs = Set([frame.left,frame.right] + openings.flatMap { [$0.left,$0.right] }).sorted()
        let ys = Set([frame.bottom,frame.top] + openings.flatMap { [$0.bottom,$0.top] }).sorted()
        var parts = [[Point]]()
        for (x,X) in zip(xs,xs.dropFirst()) where x >= frame.left && X <= frame.right && X-x > 0.001 {
            for (y,Y) in zip(ys,ys.dropFirst()) where y >= frame.bottom && Y <= frame.top && Y-y > 0.001 {
                if openings.contains(where: { $0.left < X && $0.right > x && $0.bottom < Y && $0.top > y }) { continue }
                parts.append([Point(x,y,0),Point(X,y,0),Point(X,Y,0),Point(x,Y,0)])
            }
        }
        return parts
    }
}
