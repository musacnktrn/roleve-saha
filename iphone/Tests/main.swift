// macOS WebKit bridge test with a synthetic floor. No sensor capture.
import AppKit
import WebKit
import Foundation

final class Receiver: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name=="esik" {
            guard let page=message.webView, message.frameInfo.isMainFrame,
                  message.frameInfo.request.url?.isFileURL==true,
                  let msg=message.body as? [String:Any], let action=msg["action"] as? String else { exit(4) }
            var args:[String:Any]=[:]
            switch action {
              case "device":
                args=["type":"device","info":["roomPlan":true,"depth":true,"mesh":true,"camera":"Test","pending":false]]
              case "scan":
                guard let req=ScanRequest(msg), req.name=="Salon", req.kind=="inside", req.level==0 else { exit(5) }
                var sample=Survey(request:req,source:"RoomPlan")
                sample.addSurface([Point(0,0,0),Point(3,0,0),Point(3,4,0),Point(0,4,0)],kind:"floor",id:"ornek",fill:true)
                args=["type":"scan","scan":try! sample.payload()]
              case "ack":
                guard let id=msg["session"] as? String else { exit(6) }
                page.callAsyncJavaScript("window.testAck=session",arguments:["session":id],in:nil,in:.page) { _ in }
                return
              default: exit(7)
            }
            page.callAsyncJavaScript("return window.esikReceive(payload)",arguments:["payload":args],in:nil,in:.page) { result in
                if case .failure(let err)=result { print(err.localizedDescription); exit(8) }
            }
            return
        }
        if message.name=="shot" {
            let target=CommandLine.arguments[4]
            message.webView?.takeSnapshot(with:nil) { image,_ in
                if let tiff = image?.tiffRepresentation,let png = NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:]){
                    try? png.write(to:URL(fileURLWithPath:target))
                }
            }
            return
        }
        guard let result = message.body as? String else { exit(2) }
        print(result)
        guard let data = result.data(using: .utf8),
              let report = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              report["ok"] as? Bool == true else { exit(1) }
        exit(0)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        FileHandle.standardError.write(Data(error.localizedDescription.utf8))
        exit(2)
    }
}
guard CommandLine.arguments.count == 5,
      let url = URL(string: CommandLine.arguments[1]), url.isFileURL,
      let width = Double(CommandLine.arguments[2]), let height = Double(CommandLine.arguments[3]) else { exit(2) }
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let receiver = Receiver()
let config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
config.userContentController.add(receiver, name: "done")
config.userContentController.add(receiver,name:"esik")
config.userContentController.add(receiver, name:"shot")
let js = try! String(contentsOfFile:"dokun.js",encoding:.utf8)
config.userContentController.addUserScript(WKUserScript(source:js,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
let browser = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: config)
browser.navigationDelegate = receiver
let window = NSWindow(contentRect: browser.bounds, styleMask: [.borderless], backing: .buffered, defer: false)
window.contentView = browser
window.setFrameOrigin(NSPoint(x: -20000, y: -20000))
window.orderBack(nil)
if url.isFileURL { browser.loadFileURL(url, allowingReadAccessTo:url.deletingLastPathComponent()) } else { browser.load(URLRequest(url:url)) }
DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
    browser.evaluateJavaScript("JSON.stringify({ready:document.readyState,result:document.getElementById('test-result')?.textContent,title:document.querySelector('#dlg-title')?.textContent,location:location.pathname,step:window._step,hint:document.body.innerText.slice(-220)})") { value, error in
        FileHandle.standardError.write(Data(String(describing: value ?? error?.localizedDescription ?? "bekliyor").utf8))
    }
}
DispatchQueue.main.asyncAfter(deadline: .now() + 60) {
    FileHandle.standardError.write(Data("WebKit test zaman aşımı.".utf8))
    exit(2)
}
RunLoop.main.run()
