// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title CertificateRegistry
/// @notice Accredited institutions record a fingerprint (hash) of each academic certificate.
///         Anyone can later check that a certificate is genuine, unchanged and not revoked.
/// @dev    No personal information is stored on-chain, only a salted keccak256 hash,
///         so the chain can't leak who studied what (in line with POPIA / GDPR).
contract CertificateRegistry {
    struct Certificate {
        address issuer;
        uint64 issuedAt;
        uint64 revokedAt; // 0 while valid
    }

    address public owner;
    mapping(address => string) public issuerName; // accredited institutions; empty = not accredited
    mapping(bytes32 => Certificate) private certificates;

    event IssuerAdded(address indexed issuer, string name);
    event IssuerRemoved(address indexed issuer);
    event CertificateIssued(bytes32 indexed certHash, address indexed issuer);
    event CertificateRevoked(bytes32 indexed certHash, address indexed issuer, string reason);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error NotAccredited();
    error AlreadyIssued(bytes32 certHash);
    error UnknownCertificate(bytes32 certHash);
    error NotYourCertificate(bytes32 certHash);
    error AlreadyRevoked(bytes32 certHash);
    error EmptyName();
    error ZeroAddress();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyIssuer() {
        if (bytes(issuerName[msg.sender]).length == 0) revert NotAccredited();
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    // ---------- accreditation (registry owner) ----------

    function addIssuer(address issuer, string calldata name) external onlyOwner {
        if (issuer == address(0)) revert ZeroAddress();
        if (bytes(name).length == 0) revert EmptyName();
        issuerName[issuer] = name;
        emit IssuerAdded(issuer, name);
    }

    /// @notice Stops an institution issuing new certificates. Certificates it already issued stay valid.
    function removeIssuer(address issuer) external onlyOwner {
        delete issuerName[issuer];
        emit IssuerRemoved(issuer);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    // ---------- issuing and revoking (institutions) ----------

    function issue(bytes32 certHash) public onlyIssuer {
        if (certificates[certHash].issuer != address(0)) revert AlreadyIssued(certHash);
        certificates[certHash] = Certificate(msg.sender, uint64(block.timestamp), 0);
        emit CertificateIssued(certHash, msg.sender);
    }

    /// @notice Issue a whole graduating class in one transaction (cheaper than one by one).
    function issueBatch(bytes32[] calldata certHashes) external onlyIssuer {
        for (uint256 i = 0; i < certHashes.length; i++) {
            issue(certHashes[i]);
        }
    }

    /// @notice Only the institution that issued a certificate can revoke it, e.g. after academic fraud.
    function revoke(bytes32 certHash, string calldata reason) external {
        Certificate storage c = certificates[certHash];
        if (c.issuer == address(0)) revert UnknownCertificate(certHash);
        if (c.issuer != msg.sender) revert NotYourCertificate(certHash);
        if (c.revokedAt != 0) revert AlreadyRevoked(certHash);
        c.revokedAt = uint64(block.timestamp);
        emit CertificateRevoked(certHash, msg.sender, reason);
    }

    // ---------- verifying (anyone, free: it's a read-only call) ----------

    function verify(bytes32 certHash)
        external
        view
        returns (bool valid, address issuer, string memory institution, uint64 issuedAt, uint64 revokedAt)
    {
        Certificate memory c = certificates[certHash];
        issuer = c.issuer;
        institution = issuerName[c.issuer];
        issuedAt = c.issuedAt;
        revokedAt = c.revokedAt;
        valid = c.issuer != address(0) && c.revokedAt == 0;
    }
}
