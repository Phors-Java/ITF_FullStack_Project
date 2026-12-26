
import React from "react";

const InventoryCard = ({
  inventory,
  onView,
  onEdit,
  onDelete,
}) => {
  if (!inventory) return null;

  const {
    inventory_id,
    item_name,
    item_code,
    category,
    item_type,
    quantity,
    image_path,
  } = inventory;

  const status =
    Number(quantity) <= 0
      ? "Out of Stock"
      : Number(quantity) <= 5
      ? "Low Stock"
      : "In Stock";

  const statusClass = {
    "In Stock": "success",
    "Low Stock": "warning",
    "Out of Stock": "danger",
  };

  const imageUrl = image_path
    ? `http://localhost/My-Personal-Space/backend/${image_path}`
    : null;

  return (
    <div className="inventory-card">
      <div className="inventory-card-image">
        {imageUrl ? (
          <img src={imageUrl} alt={item_name} />
        ) : (
          <div className="inventory-no-image">
            <i className="bi bi-image"></i>
            <span>No Image</span>
          </div>
        )}

        <span className={`inventory-stock-badge bg-${statusClass[status]}`}>
          {status}
        </span>
      </div>

      <div className="inventory-card-body">
        <div className="inventory-card-type">
          {item_type || "Inventory"}
        </div>

        <h5 className="inventory-card-title">
          {item_name || "Unnamed Product"}
        </h5>

        <p className="inventory-card-code">
          Code: {item_code || "-"}
        </p>

        <p className="inventory-card-category">
          Category: {category || "-"}
        </p>

        <div className="inventory-card-quantity">
          <span>Available Stock</span>
          <strong>{Number(quantity || 0).toLocaleString()}</strong>
        </div>

        <div className="inventory-card-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onView?.(inventory)}
          >
            <i className="bi bi-eye me-1"></i>
            View
          </button>

          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={() => onEdit?.(inventory)}
            title="Edit"
          >
            <i className="bi bi-pencil-square"></i>
          </button>

          <button
            type="button"
            className="btn btn-outline-danger"
            onClick={() => onDelete?.(inventory_id)}
            title="Delete"
          >
            <i className="bi bi-trash"></i>
          </button>
        </div>
      </div>
    </div>
  );
};

export default InventoryCard;
