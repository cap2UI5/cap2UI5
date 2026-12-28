# cap2UI5.github.io

Serve this directory over HTTP, for example with `python3 -m http.server 8000 --bind 127.0.0.1`.
Open the root URL and check the greeting, JavaScript download and the three guide links.
The preview loads OpenUI5 from the SAP CDN. The iframe maps the bare plugin
import to a four-operation demonstration adapter so the example remains
downloadable as a plain CAP app. The playground is deployed by cap2UI5/samples.

Run `node --test` for the landing page and approval simulation. The simulation
uses fixed values in orders.js and never connects to a service. orders.mp4
shows seven screens from samples-stack with local mocks. Recheck the video,
reset button and navigation at phone and desktop widths after UI changes.
