import React from 'react';

function LogoutModal({ onClose, onConfirm }) {
    return (
        <div id="logout-modal" className="modal" style={{ display: 'block' }}>
            <div className="modal-content">
                <h2>Log out</h2>
                <p>Are you sure you want to log out?</p>
                <div className="modal-actions">
                    <button className="modal-btn primary" onClick={onConfirm}>Log out</button>
                    <button className="modal-btn secondary" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </div>
    );
}

export default LogoutModal;
