/**
 * API service for board and resource management.
 */

export async function fetchBoardHistory(userId) {
    if (!userId) return [];
    try {
        const response = await fetch(`/api/boards?user_id=${userId}`);
        if (response.ok) {
            return await response.json();
        }
    } catch (e) {
        console.error("Failed to fetch history", e);
    }
    return [];
}

export async function createBoard(userId, title, data = '') {
    if (!userId) return null;
    try {
        const response = await fetch('/api/boards', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: userId,
                title: title,
                data: data
            })
        });
        if (response.ok) {
            return await response.json();
        }
    } catch (e) {
        console.error("Error creating board", e);
    }
    return null;
}

export async function loadBoard(boardId) {
    try {
        const response = await fetch(`/api/boards/${boardId}`);
        if (response.ok) {
            return await response.json();
        }
    } catch (e) {
        console.error("Error loading board", e);
    }
    return null;
}

export async function saveBoard(boardId, data, title) {
    if (!boardId) return false;
    try {
        const body = {};
        if (data !== undefined) body.data = data;
        if (title !== undefined) body.title = title;
        const response = await fetch(`/api/boards/${boardId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        return response.ok;
    } catch (e) {
        console.error("Error saving board", e);
        return false;
    }
}

export async function deleteBoard(boardId) {
    if (!boardId) return false;
    try {
        const response = await fetch(`/api/boards/${boardId}`, {
            method: 'DELETE'
        });
        return response.ok;
    } catch (e) {
        console.error("Error deleting board", e);
        return false;
    }
}

export async function renameBoard(boardId, title) {
    return saveBoard(boardId, undefined, title);
}
