"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasRole = hasRole;
function hasRole(user, role) {
    return user.roles.includes(role);
}
