"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordReaderRoles = void 0;
exports.canReadAllRecords = canReadAllRecords;
exports.recordReaderRoles = ["IP_OFFICER", "MANAGER_IP", "SENIOR_MANAGER", "ADMIN", "SUPER_ADMIN"];
function canReadAllRecords(user) {
    return user.roles.some((role) => exports.recordReaderRoles.includes(role));
}
