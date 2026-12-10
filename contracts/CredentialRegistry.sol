// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";

contract CredentialRegistry is AccessControl, Pausable {
    struct Credential {
        bytes32 dataHash;
        string ipfsCID;
        address issuer;
        uint256 issuedAt;
        uint256 expiresAt;
        Status status;
    }

    enum Status {
        Active,
        Revoked,
        Reinstated
    }

    mapping(uint256 => Credential) public credentials;

    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    // Administrative role transfer
    address public currentAdmin;
    address public pendingAdmin;

    event CredentialIssued(
        uint256 indexed id,
        address indexed issuer,
        bytes32 dataHash
    );

    error ZeroAddress();
    error AlreadyIssuer(address account);
    error NotAnIssuer(address account);
    error IssuerSuspended(address account);
    error NotCredentialIssuer(uint256 id, address caller);
    error UseIssuerFunctions();
    error UseAdminTransferFunctions();
    error NoPendingAdmin();
    error NotPendingAdmin(address caller);
    error SameAdmin();

    event AdminTransferProposed(address indexed currentAdmin, address indexed pendingAdmin);
    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);
    event IssuerAdded(address indexed issuer, address indexed by);
    event IssuerRemoved(address indexed issuer, address indexed by);
    event IssuerSuspensionChanged(address indexed issuer, bool suspended);

    mapping(address => bool) public suspendedIssuers;

    constructor(address admin) {
        if (admin == address(0)) revert ZeroAddress();

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        currentAdmin = admin;
    }

    modifier onlyActiveIssuer() {
        if (!hasRole(ISSUER_ROLE, msg.sender)) revert NotAnIssuer(msg.sender);
        if (suspendedIssuers[msg.sender]) revert IssuerSuspended(msg.sender);
        _;
    }

    modifier onlyIssuerOf(uint256 id) {
        if (credentials[id].issuer != msg.sender)
            revert NotCredentialIssuer(id, msg.sender);
        _;
    }

    function addIssuer(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (account == address(0)) revert ZeroAddress();
        if (hasRole(ISSUER_ROLE, account)) revert AlreadyIssuer(account);
        _grantRole(ISSUER_ROLE, account);
        emit IssuerAdded(account, msg.sender);
    }

    function removeIssuer(
        address account
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!hasRole(ISSUER_ROLE, account)) revert NotAnIssuer(account);
        _revokeRole(ISSUER_ROLE, account);
        delete suspendedIssuers[account];
        emit IssuerRemoved(account, msg.sender);
    }

    function setIssuerSuspended(
        address account,
        bool suspended
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!hasRole(ISSUER_ROLE, account)) revert NotAnIssuer(account);
        suspendedIssuers[account] = suspended;
        emit IssuerSuspensionChanged(account, suspended);
    }

    // Two-step admin transfer
    function proposeAdmin(address newAdmin)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (newAdmin == address(0)) revert ZeroAddress();
        if (newAdmin == currentAdmin) revert SameAdmin();

        pendingAdmin = newAdmin;

        emit AdminTransferProposed(currentAdmin, newAdmin);
    }

    function acceptAdmin() external {
        if (pendingAdmin == address(0)) revert NoPendingAdmin();
        if (msg.sender != pendingAdmin) revert NotPendingAdmin(msg.sender);

        address previousAdmin = currentAdmin;

        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _revokeRole(DEFAULT_ADMIN_ROLE, previousAdmin);

        currentAdmin = msg.sender;
        pendingAdmin = address(0);

        emit AdminTransferred(previousAdmin, msg.sender);
    }

    // Emergency pause controls
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function issueCredential(
        uint256 id,
        bytes32 dataHash,
        string memory ipfsCID,
        uint256 expiresAt
    ) external onlyActiveIssuer whenNotPaused {
        _issue(id, dataHash, ipfsCID, expiresAt);
    }

    // ---------------------------------------------------------------
    // Batch issuance (Student 7)
    // ---------------------------------------------------------------

    /// @notice Upper bound on one batch, so the loop can never run out of block gas.
    uint256 public constant MAX_BATCH_SIZE = 50;

    error EmptyBatch();
    error BatchTooLarge(uint256 size, uint256 maxSize);
    error BatchLengthMismatch();

    event BatchIssued(address indexed issuer, uint256 count);

    /// @notice Issues several credentials in one transaction.
    /// @dev All-or-nothing: if any item is invalid or its ID already exists
    ///      (on-chain or earlier in the same batch), the whole batch reverts.
    function batchIssue(
        uint256[] calldata ids,
        bytes32[] calldata dataHashes,
        string[] calldata ipfsCIDs,
        uint256[] calldata expiries
    ) external onlyActiveIssuer whenNotPaused {
        uint256 count = ids.length;

        if (count == 0) revert EmptyBatch();
        if (count > MAX_BATCH_SIZE) revert BatchTooLarge(count, MAX_BATCH_SIZE);
        if (
            dataHashes.length != count ||
            ipfsCIDs.length != count ||
            expiries.length != count
        ) revert BatchLengthMismatch();

        for (uint256 i = 0; i < count; ) {
            // Each item is written before the next one is checked, so a
            // repeated ID inside the same batch fails the duplicate check.
            _issue(ids[i], dataHashes[i], ipfsCIDs[i], expiries[i]);
            unchecked {
                ++i;
            }
        }

        emit BatchIssued(msg.sender, count);
    }

    /// @dev Shared validation and storage for single and batch issuance.
    function _issue(
        uint256 id,
        bytes32 dataHash,
        string memory ipfsCID,
        uint256 expiresAt
    ) internal {
        require(id != 0, "Invalid credential ID");
        require(dataHash != bytes32(0), "Invalid hash");
        require(bytes(ipfsCID).length > 0, "Empty IPFS CID");
        require(expiresAt > block.timestamp, "Invalid expiry date");
        require(
            credentials[id].issuer == address(0),
            "Credential already exists"
        );

        credentials[id] = Credential({
            dataHash: dataHash,
            ipfsCID: ipfsCID,
            issuer: msg.sender,
            issuedAt: block.timestamp,
            expiresAt: expiresAt,
            status: Status.Active
        });

        emit CredentialIssued(id, msg.sender, dataHash);
    }

    error CredentialNotFound(uint256 id);

    function verifyCredential(
        uint256 id,
        bytes32 dataHash
    ) external view returns (bool) {
        Credential storage credential = credentials[id];

        if (credential.issuer == address(0)) {
            return false;
        }

        if (credential.dataHash != dataHash) {
            return false;
        }

        if (
            credential.status != Status.Active &&
            credential.status != Status.Reinstated
        ) {
            return false;
        }

        if (block.timestamp >= credential.expiresAt) {
            return false;
        }

        return true;
    }

    function getCredential(
        uint256 id
    ) external view returns (Credential memory) {
        Credential storage credential = credentials[id];

        if (credential.issuer == address(0)) {
            revert CredentialNotFound(id);
        }

        return credential;
    }

    error InvalidTransition(Status from, Status to);

    event CredentialRevoked(
        uint256 indexed id,
        address indexed by,
        string reason
    );
    event CredentialReinstated(uint256 indexed id, address indexed by);

    function revokeCredential(
        uint256 id,
        string calldata reason
    ) external onlyActiveIssuer onlyIssuerOf(id) {
        Credential storage c = credentials[id];

        if (c.status == Status.Revoked)
            revert InvalidTransition(c.status, Status.Revoked);

        c.status = Status.Revoked;
        emit CredentialRevoked(id, msg.sender, reason);
    }

    function reinstateCredential(
        uint256 id
    ) external onlyActiveIssuer onlyIssuerOf(id) {
        Credential storage c = credentials[id];

        if (c.status != Status.Revoked)
            revert InvalidTransition(c.status, Status.Reinstated);

        c.status = Status.Reinstated;
        emit CredentialReinstated(id, msg.sender);
    }

    event CredentialRenewed(
        uint256 indexed id,
        uint256 previousExpiry,
        uint256 newExpiry
    );

    function renewCredential(
        uint256 id,
        uint256 newExpiry
    ) external onlyActiveIssuer whenNotPaused {
        Credential storage credential = credentials[id];

        if (credential.issuer == address(0)) {
            revert CredentialNotFound(id);
        }

        if (credential.issuer != msg.sender) {
            revert NotCredentialIssuer(id, msg.sender);
        }

        require(
            credential.status == Status.Active ||
                credential.status == Status.Reinstated,
            "Credential status does not allow renewal"
        );

        uint256 previousExpiry = credential.expiresAt;

        require(newExpiry > block.timestamp, "Invalid expiry date");
        require(newExpiry > previousExpiry, "New expiry must extend validity");

        credential.expiresAt = newExpiry;
        emit CredentialRenewed(id, previousExpiry, newExpiry);
    }
    // ---------------------------------------------------------------
    // Dispute management (Student 8)
    // ---------------------------------------------------------------

    enum DisputeStatus {
        None,
        Open,
        Resolved,
        Rejected
    }

    struct Dispute {
        bytes32 reasonHash;   // hash/CID of the objection, details stay off-chain
        bytes32 responseHash; // hash/CID of the issuer's answer
        uint40 openedAt;
        uint40 closedAt;
        DisputeStatus status; // the last three fields share one storage slot
    }

    // credential ID => objector address => dispute
    mapping(uint256 => mapping(address => Dispute)) private disputes;

    error ZeroHash();
    error DisputeAlreadyExists(uint256 id, address raiser);
    error DisputeNotFound(uint256 id, address raiser);
    error InvalidDisputeState(uint256 id, address raiser, DisputeStatus current);

    event DisputeOpened(
        uint256 indexed id,
        address indexed raiser,
        bytes32 reasonHash
    );
    event DisputeResolved(
        uint256 indexed id,
        address indexed raiser,
        address indexed by,
        bool accepted,
        bytes32 responseHash
    );

    /// @notice Flags a credential as disputed. Does not change its validity.
    function openDispute(
        uint256 id,
        bytes32 reasonHash
    ) external whenNotPaused {
        if (credentials[id].issuer == address(0)) revert CredentialNotFound(id);
        if (reasonHash == bytes32(0)) revert ZeroHash();

        Dispute storage d = disputes[id][msg.sender];
        if (d.status != DisputeStatus.None)
            revert DisputeAlreadyExists(id, msg.sender);

        d.reasonHash = reasonHash;
        d.openedAt = uint40(block.timestamp);
        d.status = DisputeStatus.Open;

        emit DisputeOpened(id, msg.sender, reasonHash);
    }

    /// @notice Only the issuing college answers a dispute on its credential.
    function resolveDispute(
        uint256 id,
        address raiser,
        bool accepted,
        bytes32 responseHash
    ) external onlyActiveIssuer onlyIssuerOf(id) whenNotPaused {
        if (responseHash == bytes32(0)) revert ZeroHash();

        Dispute storage d = disputes[id][raiser];
        if (d.status != DisputeStatus.Open)
            revert InvalidDisputeState(id, raiser, d.status);

        d.status = accepted ? DisputeStatus.Resolved : DisputeStatus.Rejected;
        d.responseHash = responseHash;
        d.closedAt = uint40(block.timestamp);

        emit DisputeResolved(id, raiser, msg.sender, accepted, responseHash);
    }

    function getDispute(
        uint256 id,
        address raiser
    ) external view returns (Dispute memory) {
        Dispute memory d = disputes[id][raiser];
        if (d.status == DisputeStatus.None) revert DisputeNotFound(id, raiser);
        return d;
    }




    function grantRole(
        bytes32 role,
        address account
    ) public override onlyRole(getRoleAdmin(role)) {
        if (role == ISSUER_ROLE) revert UseIssuerFunctions();
        if (role == DEFAULT_ADMIN_ROLE) revert UseAdminTransferFunctions();

        super.grantRole(role, account);
    }

    function revokeRole(
        bytes32 role,
        address account
    ) public override onlyRole(getRoleAdmin(role)) {
        if (role == ISSUER_ROLE) revert UseIssuerFunctions();
        if (role == DEFAULT_ADMIN_ROLE) revert UseAdminTransferFunctions();

        super.revokeRole(role, account);
    }

    function renounceRole(
        bytes32 role,
        address callerConfirmation
    ) public override {
        if (role == DEFAULT_ADMIN_ROLE) revert UseAdminTransferFunctions();

        super.renounceRole(role, callerConfirmation);
    }
}
