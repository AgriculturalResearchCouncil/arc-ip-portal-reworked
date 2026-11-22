"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.query = query;
exports.bindValues = bindValues;
const pool_1 = require("./pool");
async function query(statement, bind) {
    const pool = await (0, pool_1.getPool)();
    const request = pool.request();
    return (bind ? bind(request) : request).query(statement);
}
function bindValues(request, values) {
    for (const [name, value] of Object.entries(values))
        request.input(name, value);
    return request;
}
