import RoomPlan
import simd
import Foundation

enum RoomSurvey {
    static func polygon(_ s: CapturedRoom.Surface, floor: Bool = false) -> [Point] {
        var corners = s.polygonCorners
        // The dimensions of a floor must not fill missing or concave sections.
        if corners.isEmpty && !floor {
            let x = s.dimensions.x/2, y = s.dimensions.y/2
            guard x > 0, y > 0 else { return [] }
            corners = [Point(-x,-y,0), Point(x,-y,0), Point(x,y,0), Point(-x,y,0)]
        }
        return corners.map { SurveyMath.world($0,s.transform) }
    }

    static func make(_ room: CapturedRoom, request: ScanRequest) -> Survey {
        var result = Survey(request:request,source:"RoomPlan")
        let apertures = room.windows + room.doors + room.openings
        var unfilled = [String]()
        var curved = 0
        for (list, kind) in [(room.walls,"wall"),(room.floors,"floor"),(room.doors,"door"),
                             (room.windows,"window"),(room.openings,"opening")] {
            for s in list {
                guard s.confidence != .low else { result.skipped += 1; continue }
                guard s.curve == nil else { result.skipped += 1; curved += 1; continue }
                let shape = polygon(s,floor:kind == "floor")
                let id = s.identifier.uuidString
                let inverse = simd_inverse(s.transform)
                let children = apertures.filter { opening in
                    if let parent = opening.parentIdentifier { return parent == s.identifier }
                    guard kind == "wall" else { return false }
                    let center = inverse * opening.transform.columns.3
                    let extra = opening.dimensions * 0.5
                    // Unknown parent. Keep any potentially intersected wall unfilled.
                    return abs(center.z) <= 0.20 &&
                        abs(center.x) <= s.dimensions.x * 0.5 + extra.x &&
                        abs(center.y) <= s.dimensions.y * 0.5 + extra.y
                }
                let solid = (kind == "wall" && children.isEmpty) || kind == "floor"
                result.addSurface(shape,kind:kind,id:id,fill:solid)
                if kind != "wall" || children.isEmpty { continue }
                // Never turn a known door/window into a flat measurable wall.
                guard children.allSatisfy({ $0.parentIdentifier != nil && $0.curve == nil && $0.confidence != .low }) else {
                    unfilled.append(id)
                    continue
                }
                let local: ([Point]) -> [Point] = { points in
                    points.map { p in
                        let q = inverse * SIMD4<Float>(p.x,p.z,-p.y,1)
                        return Point(q.x,q.y,q.z)
                    }
                }
                guard let parts = WallParts.withoutHoles(outer:local(shape),
                                       holes:children.map { local(polygon($0)) }) else {
                    unfilled.append(id)
                    continue
                }
                for rect in parts {
                    let converted = rect.map { SurveyMath.world($0,s.transform) }
                    let offset = result.vertices.count
                    guard result.faces.count + 2 <= Survey.faceLimit else { result.skipped += 1; break }
                    result.vertices += converted.map(SurveyMath.array)
                    result.faces.append([offset,offset+1,offset+2])
                    result.faces.append([offset,offset+2,offset+3])
                }
            }
        }
        result.meta["unfilledWallIds"] = unfilled
        result.meta["curvedSurfacesSkipped"] = curved
        result.meta["parametric"] = true
        result.meta["aperturesAreOutlines"] = true
        result.meta["objectCount"] = room.objects.count
        result.meta["unassignedOpenings"] = apertures.filter { $0.parentIdentifier == nil }.count
        return result
    }
}
