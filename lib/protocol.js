//#region src/protocol.ts
const WEAVE_PROJECTION = "weave";
const WEAVE_COMMAND = "weave";
const WEAVE_STATE_VERSION = 3;
function encodeCommand(command) {
	return JSON.stringify(command);
}
//#endregion
export { WEAVE_COMMAND, WEAVE_PROJECTION, WEAVE_STATE_VERSION, encodeCommand };

//# sourceMappingURL=protocol.js.map