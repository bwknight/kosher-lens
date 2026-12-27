import XCTest

/// Needs the demo server on port 8099 (see README). Not part of the default test run.
final class BarcodeFlowTests: XCTestCase {
    func testTypedBarcodeShowsAResult() {
        let app = XCUIApplication()
        app.launchArguments = ["-startTab", "barcode", "-country", "US", "-AppleLanguages", "(en)"]
        app.launch()
        let field = app.textFields["Type a barcode"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText("7290000066318")
        app.buttons["Look up"].tap()
        XCTAssertTrue(app.buttons["Take a photo of the package"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["We found no certification for this product. It has been sent for review."].exists)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "result"; shot.lifetime = .keepAlways
        add(shot)
        app.buttons["Done"].tap()
        app.tabBars.buttons["History"].tap()
        XCTAssertTrue(app.staticTexts["Unverified"].waitForExistence(timeout: 5))
    }
}
