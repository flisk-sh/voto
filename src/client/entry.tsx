// The browser bundle. It holds no server code and no secret; loaders ran on the server and their data arrives in
// <script type="application/json" id="voto-data">.
import { hydrateApp } from "./hydrate";

hydrateApp(document);
