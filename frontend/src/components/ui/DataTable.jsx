import React, { useState, useMemo, useCallback, useEffect } from 'react';
import PropTypes from 'prop-types';
import { Table, Button, Dropdown, Form, Pagination, Spinner, Badge, InputGroup, ButtonGroup } from 'react-bootstrap';
import { FaSort, FaSortUp, FaSortDown, FaSearch, FaDownload, FaFilter, FaColumns } from 'react-icons/fa';
import { format } from 'date-fns';
import './DataTable.css';

/**
 * DataTable - Advanced table with search, sort, filter, pagination, column visibility, and export
 */
const DataTable = ({
  columns = [],
  data = [],
  keyField = 'id',
  sortable = true,
  filterable = true,
  searchable = true,
  pagination = true,
  pageSize = 25,
  pageSizeOptions = [10, 25, 50, 100],
  exportable = true,
  columnVisibility = true,
  rowActions,
  selectionMode = false, // 'single' | 'multiple' | false
  onSelectionChange,
  loading = false,
  emptyMessage = 'No data available',
  loadingMessage = 'Loading data...',
  errorMessage = 'Failed to load data',
  error = null,
  striped = true,
  hover = true,
  bordered = false,
  size = 'sm', // 'sm' | 'md' | 'lg'
  caption,
  className = '',
  'aria-label': ariaLabel = 'Data table',
}) => {
  // State
  const [sortConfig, setSortConfig] = useState({ field: null, direction: 'asc' });
  const [searchTerm, setSearchTerm] = useState('');
  const [filters, setFilters] = useState({});
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedPageSize, setSelectedPageSize] = useState(pageSize);
  const [visibleColumns, setVisibleColumns] = useState(
    columns.filter(c => c.visible !== false).map(c => c.field)
  );
  const [selectedRows, setSelectedRows] = useState(new Set());
  const [expandedRow, setExpandedRow] = useState(null);

  // Get visible column definitions
  const visibleColumnDefs = useMemo(() =>
    columns.filter(col => visibleColumns.includes(col.field)),
    [columns, visibleColumns]
  );

  // Filter and sort data
  const filteredAndSortedData = useMemo(() => {
    let result = [...data];

    // Apply search
    if (searchTerm && searchable) {
      const term = searchTerm.toLowerCase();
      result = result.filter(row =>
        visibleColumnDefs.some(col => {
          const value = row[col.field];
          if (value === null || value === undefined) return false;
          return String(value).toLowerCase().includes(term);
        })
      );
    }

    // Apply filters
    if (filterable) {
      Object.entries(filters).forEach(([field, value]) => {
        if (value === '' || value === null || value === undefined || (Array.isArray(value) && value.length === 0)) return;

        const col = columns.find(c => c.field === field);
        if (!col) return;

        result = result.filter(row => {
          const rowValue = row[field];
          if (col.filterType === 'select' && Array.isArray(value)) {
            return value.includes(rowValue);
          }
          if (col.filterType === 'date') {
            if (value.start && new Date(rowValue) < new Date(value.start)) return false;
            if (value.end && new Date(rowValue) > new Date(value.end)) return false;
            return true;
          }
          if (col.filterType === 'number') {
            if (value.min !== undefined && rowValue < value.min) return false;
            if (value.max !== undefined && rowValue > value.max) return false;
            return true;
          }
          return String(rowValue).toLowerCase().includes(String(value).toLowerCase());
        });
      });
    }

    // Apply sorting
    if (sortConfig.field && sortable) {
      const col = columns.find(c => c.field === sortConfig.field);
      result.sort((a, b) => {
        const aVal = a[sortConfig.field];
        const bVal = b[sortConfig.field];

        if (aVal === null || aVal === undefined) return 1;
        if (bVal === null || bVal === undefined) return -1;

        let comparison = 0;
        if (col?.sortType === 'number') {
          comparison = aVal - bVal;
        } else if (col?.sortType === 'date') {
          comparison = new Date(aVal) - new Date(bVal);
        } else {
          comparison = String(aVal).localeCompare(String(bVal));
        }

        return sortConfig.direction === 'asc' ? comparison : -comparison;
      });
    }

    return result;
  }, [data, searchTerm, filters, sortConfig, visibleColumnDefs, columns, sortable, filterable, searchable]);

  // Handle sorting
  const handleSort = useCallback((field) => {
    if (!sortable) return;

    setSortConfig(prev => ({
      field,
      direction: prev.field === field && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
    setCurrentPage(1);
  }, [sortable]);

  // Handle search
  const handleSearch = useCallback((e) => {
    setSearchTerm(e.target.value);
    setCurrentPage(1);
  }, []);

  // Handle filter change
  const handleFilterChange = useCallback((field, value) => {
    setFilters(prev => ({
      ...prev,
      [field]: value,
    }));
    setCurrentPage(1);
  }, []);

  // Clear all filters
  const clearFilters = useCallback(() => {
    setFilters({});
    setSearchTerm('');
    setCurrentPage(1);
  }, []);

  // Handle row selection
  const handleRowSelect = useCallback((rowKey, selected) => {
    setSelectedRows(prev => {
      const next = new Set(prev);
      if (selected) {
        next.add(rowKey);
      } else {
        next.delete(rowKey);
      }
      return next;
    });
    if (onSelectionChange) {
      const next = new Set(selectedRows);
      if (selected) next.add(rowKey); else next.delete(rowKey);
      onSelectionChange(Array.from(next).map(k => data.find(d => d[keyField] === k)).filter(Boolean));
    }
  }, [selectedRows, data, keyField, onSelectionChange]);

  const handleSelectAll = useCallback((selected) => {
    const keys = filteredAndSortedData.map(row => row[keyField]);
    if (selected) {
      setSelectedRows(new Set(keys));
    } else {
      setSelectedRows(new Set());
    }
    if (onSelectionChange) {
      onSelectionChange(selected ? filteredAndSortedData : []);
    }
  }, [filteredAndSortedData, keyField, onSelectionChange]);

  // Toggle column visibility
  const toggleColumn = useCallback((field) => {
    setVisibleColumns(prev =>
      prev.includes(field)
        ? prev.filter(f => f !== field)
        : [...prev, field]
    );
  }, []);

  // Toggle row expansion
  // eslint-disable-next-line no-unused-vars
  const toggleRowExpansion = useCallback((rowKey) => {
    setExpandedRow(prev => prev === rowKey ? null : rowKey);
  }, []);

  // Export to CSV
  const exportToCSV = useCallback(() => {
    if (!exportable) return;

    const headers = visibleColumnDefs.map(col => col.header).join(',');
    const rows = filteredAndSortedData.map(row =>
      visibleColumnDefs.map(col => {
        const value = row[col.field];
        const formatted = col.render ? col.render(value, row) : value;
        // Escape CSV values
        if (formatted === null || formatted === undefined) return '';
        const str = String(formatted);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      }).join(',')
    );

    const csv = [headers, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `export-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, [exportable, visibleColumnDefs, filteredAndSortedData]);

  // Export to JSON
  const exportToJSON = useCallback(() => {
    if (!exportable) return;

    const exportData = filteredAndSortedData.map(row => {
      const obj = {};
      visibleColumnDefs.forEach(col => {
        obj[col.field] = row[col.field];
      });
      return obj;
    });

    const json = JSON.stringify(exportData, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `export-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, [exportable, visibleColumnDefs, filteredAndSortedData]);

  // Pagination
  const totalPages = Math.ceil(filteredAndSortedData.length / selectedPageSize);
  const paginatedData = pagination
    ? filteredAndSortedData.slice((currentPage - 1) * selectedPageSize, currentPage * selectedPageSize)
    : filteredAndSortedData;

  // Reset page when total pages changes
  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  // Loading state
  if (loading) {
    return (
      <div className="datatable-container" style={{ minHeight: '300px' }}>
        <div className="datatable-loading d-flex align-items-center justify-content-center" style={{ minHeight: '300px' }}>
          <div className="text-center">
            <Spinner animation="border" variant="primary" style={{ width: '3rem', height: '3rem' }} />
            <p className="text-secondary mt-3 mb-0">{loadingMessage}</p>
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="datatable-container">
        <div className="datatable-error alert alert-danger" role="alert">
          <div className="d-flex align-items-center">
            <svg className="me-2" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            <span>{errorMessage}: {error}</span>
          </div>
        </div>
      </div>
    );
  }

  // Empty state
  if (filteredAndSortedData.length === 0) {
    return (
      <div className="datatable-container">
        <div className="datatable-empty d-flex align-items-center justify-content-center" style={{ minHeight: '300px' }}>
          <div className="text-center p-4">
            <svg className="mb-3" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: 'var(--text-muted)' }}>
              <path d="M3 3v18h18"></path>
              <path d="M19 9V5a2 2 0 0 0-2-2h-9a2 2 0 0 0-2 2v4"></path>
            </svg>
            <p className="text-secondary mb-0">{emptyMessage}</p>
            {(searchTerm || Object.keys(filters).length > 0) && (
              <Button variant="outline-secondary" size="sm" onClick={clearFilters} className="mt-3">
                <FaFilter className="me-1" /> Clear Filters
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Render cell value
  const renderCell = (row, col) => {
    const value = row[col.field];
    if (col.render) return col.render(value, row);

    if (value === null || value === undefined) return <span className="text-muted">—</span>;

    if (col.type === 'date') {
      return <span>{format(new Date(value), col.dateFormat || 'MM/dd/yyyy')}</span>;
    }
    if (col.type === 'datetime') {
      return <span>{format(new Date(value), col.dateFormat || 'MM/dd/yyyy HH:mm')}</span>;
    }
    if (col.type === 'number') {
      return <span style={{ fontFamily: 'var(--font-mono)', textAlign: 'right' }}>{Number(value).toLocaleString(col.locale, col.numberFormat)}</span>;
    }
    if (col.type === 'percent') {
      return <span style={{ fontFamily: 'var(--font-mono)' }}>{(Number(value) * 100).toFixed(col.decimals || 1)}%</span>;
    }
    if (col.type === 'badge') {
      const variant = col.badgeVariant?.(value) || 'secondary';
      return <Badge variant={variant}>{value}</Badge>;
    }
    if (col.type === 'risk') {
      const riskVariants = { LOW: 'success', MEDIUM: 'warning', HIGH: 'danger', CRITICAL: 'dark' };
      return <Badge variant={riskVariants[value] || 'secondary'} className="fs-6">{value}</Badge>;
    }

    return <span>{value}</span>;
  };

  return (
    <div className={`datatable-container ${className}`} role="region" aria-label={ariaLabel} tabIndex="0">
      {/* Toolbar */}
      <div className="datatable-toolbar d-flex flex-wrap align-items-center gap-2 mb-3">
        {/* Search */}
        {searchable && (
          <div className="datatable-search flex-grow-1" style={{ maxWidth: '400px' }}>
            <InputGroup size="sm">
              <InputGroup.Text bg="transparent" border="end-0">
                <FaSearch className="text-secondary" />
              </InputGroup.Text>
              <Form.Control
                type="search"
                placeholder="Search..."
                value={searchTerm}
                onChange={handleSearch}
                aria-label="Search table"
              />
              {searchTerm && (
                <Button variant="outline-secondary" onClick={() => setSearchTerm('')} aria-label="Clear search">
                  ×
                </Button>
              )}
            </InputGroup>
          </div>
        )}

        {/* Column Visibility */}
        {columnVisibility && columns.length > 5 && (
          <Dropdown as={ButtonGroup} size="sm">
            <Dropdown.Toggle variant="outline-secondary" size="sm" id="btn-dropdown-cols" className="d-flex align-items-center shadow-xs">
              <FaColumns className="me-1" />
              Columns
            </Dropdown.Toggle>
            <Dropdown.Menu align="end">
              {columns.map(col => (
                <Dropdown.Item key={col.field} className="d-flex align-items-center" onClick={() => toggleColumn(col.field)}>
                  <input
                    type="checkbox"
                    checked={visibleColumns.includes(col.field)}
                    onChange={() => {}}
                    className="me-2"
                    readOnly
                  />
                  {col.header}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown>
        )}

        {/* Export */}
        {exportable && (
          <Dropdown as={ButtonGroup} size="sm">
            <Dropdown.Toggle variant="outline-secondary" size="sm" id="btn-dropdown-export" className="d-flex align-items-center shadow-xs">
              <FaDownload className="me-1" />
              Export
            </Dropdown.Toggle>
            <Dropdown.Menu align="end">
              <Dropdown.Item onClick={exportToCSV}>
                <FaDownload className="me-2" /> CSV
              </Dropdown.Item>
              <Dropdown.Item onClick={exportToJSON}>
                <span className="me-2">{'{'}{'}'}</span> JSON
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>
        )}

        {/* Results Info */}
        <div className="datatable-info text-secondary small ms-auto">
          Showing {((currentPage - 1) * selectedPageSize) + 1}–{Math.min(currentPage * selectedPageSize, filteredAndSortedData.length)} of {filteredAndSortedData.length} results
        </div>
      </div>

      {/* Active Filters Bar */}
      {(Object.keys(filters).length > 0 || searchTerm) && (
        <div className="datatable-filters-bar d-flex flex-wrap align-items-center gap-2 mb-3 p-2" style={{ background: 'var(--bg-tertiary)', borderRadius: '8px' }}>
          <span className="text-secondary small fw-bold me-2">Active filters:</span>
          {searchTerm && (
            <Badge bg="secondary" className="d-flex align-items-center gap-1 py-1 px-2">
              <span>Search: <strong>{searchTerm}</strong></span>
              <span
                role="button"
                tabIndex={0}
                className="ms-1 fw-bold text-white"
                style={{ cursor: 'pointer', lineHeight: 1 }}
                onClick={() => setSearchTerm('')}
                onKeyDown={(e) => e.key === 'Enter' && setSearchTerm('')}
                aria-label="Clear search"
              >
                &times;
              </span>
            </Badge>
          )}
          {Object.entries(filters).map(([field, value]) => {
            const col = columns.find(c => c.field === field);
            const label = col?.header || field;
            return (
              <Badge key={field} bg="info" className="d-flex align-items-center gap-1 py-1 px-2">
                <span>{label}: <strong>{Array.isArray(value) ? value.join(', ') : value}</strong></span>
                <span
                  role="button"
                  tabIndex={0}
                  className="ms-1 fw-bold text-white"
                  style={{ cursor: 'pointer', lineHeight: 1 }}
                  onClick={() => handleFilterChange(field, '')}
                  onKeyDown={(e) => e.key === 'Enter' && handleFilterChange(field, '')}
                  aria-label={`Clear ${label} filter`}
                >
                  &times;
                </span>
              </Badge>
            );
          })}
          {Object.keys(filters).length > 0 && (
            <Button variant="outline-secondary" size="sm" onClick={clearFilters}>
              <FaFilter className="me-1" /> Clear All
            </Button>
          )}
        </div>
      )}

      {/* Table */}
      <div className="datatable-wrapper" style={{ overflowX: 'auto' }}>
        <Table
          striped={striped}
          hover={hover}
          bordered={bordered}
          size={size}
          className="datatable-table"
          responsive
        >
          <caption className="visually-hidden">{caption || ariaLabel}</caption>
          <thead className="datatable-head">
            <tr>
              {selectionMode && (
                <th style={{ width: '40px' }}>
                  <input
                    type="checkbox"
                    checked={selectedRows.size === paginatedData.length && paginatedData.length > 0}
                    indeterminate={selectedRows.size > 0 && selectedRows.size < paginatedData.length}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    aria-label="Select all rows"
                  />
                </th>
              )}
              {visibleColumnDefs.map(col => (
                <th
                  key={col.field}
                  style={{ width: col.width, minWidth: col.minWidth, cursor: sortable && col.sortable !== false ? 'pointer' : 'default' }}
                  onClick={() => sortable && col.sortable !== false && handleSort(col.field)}
                  aria-sort={sortConfig.field === col.field ? (sortConfig.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                  scope="col"
                >
                  <div className="d-flex align-items-center justify-content-between">
                    <span>{col.header}</span>
                    {sortable && col.sortable !== false && (
                      <span className="ms-1">
                        {sortConfig.field === col.field ? (
                          sortConfig.direction === 'asc' ? <FaSortUp /> : <FaSortDown />
                        ) : (
                          <FaSort style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }} />
                        )}
                      </span>
                    )}
                  </div>
                  {/* Column Filter */}
                  {filterable && col.filterable !== false && (
                    <div className="datatable-column-filter mt-1">
                      {col.filterType === 'select' && col.filterOptions && (
                        <Form.Select
                          size="sm"
                          value={filters[col.field] || ''}
                          onChange={(e) => handleFilterChange(col.field, e.target.value)}
                          aria-label={`Filter by ${col.header}`}
                          options={[{ value: '', label: 'All' }, ...col.filterOptions.map(opt => ({ value: opt.value, label: opt.label }))]}
                        />
                      )}
                      {col.filterType === 'text' && (
                        <Form.Control
                          size="sm"
                          type="text"
                          placeholder={`Filter ${col.header}...`}
                          value={filters[col.field] || ''}
                          onChange={(e) => handleFilterChange(col.field, e.target.value)}
                          aria-label={`Filter by ${col.header}`}
                        />
                      )}
                    </div>
                  )}
                </th>
              ))}
              {rowActions && (
                <th style={{ minWidth: '180px', textAlign: 'center' }}>Actions</th>
              )}
            </tr>
          </thead>
          <tbody className="datatable-body">
            {paginatedData.map((row, rowIndex) => {
              const rowKey = row[keyField];
              const isSelected = selectedRows.has(rowKey);
              const isExpanded = expandedRow === rowKey;
              // Find the column with expandedRender
              const expandedCol = visibleColumnDefs.find(c => c.expandedRender);

              return (
                <React.Fragment key={rowKey}>
                  <tr
                    className={`datatable-row ${isSelected ? 'selected' : ''} ${rowIndex % 2 === 1 && striped ? 'striped' : ''}`}
                    style={{
                      backgroundColor: isSelected ? 'var(--accent-blue-muted)' : undefined,
                    }}
                    onClick={() => selectionMode && handleRowSelect(rowKey, !isSelected)}
                  >
                    {selectionMode && (
                      <td className="text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => { e.stopPropagation(); handleRowSelect(rowKey, e.target.checked); }}
                          aria-label={`Select row ${rowIndex + 1}`}
                        />
                      </td>
                    )}
                    {visibleColumnDefs.map(col => (
                      <td key={col.field} style={{ textAlign: col.align }}>
                        {renderCell(row, col)}
                      </td>
                    ))}
                    {rowActions && (
                      <td className="text-center">
                        <div className="d-flex align-items-center justify-content-center gap-1" role="group">
                          {rowActions.map((action, i) => (
                            <Button
                              key={i}
                              variant={action.variant || 'outline-secondary'}
                              size="sm"
                              className="px-2 py-1 text-nowrap d-inline-flex align-items-center"
                              onClick={(e) => { e.stopPropagation(); action.onClick(row); }}
                              disabled={action.disabled?.(row)}
                              aria-label={action.label}
                              title={action.label}
                            >
                              {action.icon && <span className="d-inline-flex align-items-center me-1">{action.icon}</span>}
                              {action.label && <span>{action.label}</span>}
                            </Button>
                          ))}
                        </div>
                      </td>
                    )}
                  </tr>
                  {isExpanded && expandedCol && (
                    <tr className="datatable-expanded-row">
                      <td colSpan={visibleColumnDefs.length + (selectionMode ? 1 : 0) + (rowActions ? 1 : 0)}>
                        <div className="datatable-expanded-content p-3" style={{ background: 'var(--bg-tertiary)' }}>
                          {expandedCol.expandedRender(row)}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </Table>
      </div>

      {/* Pagination */}
      {pagination && totalPages > 1 && (
        <div className="datatable-pagination d-flex align-items-center justify-content-between mt-3">
          <div className="datatable-page-size">
            <Form.Select
              size="sm"
              value={selectedPageSize}
              onChange={(e) => { setSelectedPageSize(Number(e.target.value)); setCurrentPage(1); }}
              style={{ width: 'auto', display: 'inline-block' }}
              aria-label="Rows per page"
            >
              {pageSizeOptions.map(size => (
                <option key={size} value={size}>{size} per page</option>
              ))}
            </Form.Select>
          </div>
          <Pagination>
            <Pagination.First
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              aria-label="First page"
            />
            <Pagination.Prev
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              aria-label="Previous page"
            />
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
              let pageNum;
              if (totalPages <= 5) {
                pageNum = i + 1;
              } else if (currentPage <= 3) {
                pageNum = i + 1;
              } else if (currentPage >= totalPages - 2) {
                pageNum = totalPages - 4 + i;
              } else {
                pageNum = currentPage - 2 + i;
              }
              return (
                <Pagination.Item
                  key={pageNum}
                  active={currentPage === pageNum}
                  onClick={() => setCurrentPage(pageNum)}
                  aria-label={`Page ${pageNum}`}
                  aria-current={currentPage === pageNum ? 'page' : undefined}
                >
                  {pageNum}
                </Pagination.Item>
              );
            })}
            <Pagination.Next
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              aria-label="Next page"
            />
            <Pagination.Last
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages}
              aria-label="Last page"
            />
          </Pagination>
        </div>
      )}
    </div>
  );
};

DataTable.propTypes = {
  columns: PropTypes.arrayOf(PropTypes.shape({
    field: PropTypes.string.isRequired,
    header: PropTypes.string.isRequired,
    type: PropTypes.oneOf(['text', 'number', 'date', 'datetime', 'percent', 'badge', 'risk']),
    render: PropTypes.func,
    sortable: PropTypes.bool,
    filterable: PropTypes.bool,
    filterType: PropTypes.oneOf(['text', 'select', 'date', 'number']),
    filterOptions: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string, label: PropTypes.string })),
    width: PropTypes.string,
    minWidth: PropTypes.string,
    align: PropTypes.oneOf(['left', 'center', 'right']),
    visible: PropTypes.bool,
    badgeVariant: PropTypes.func,
    numberFormat: PropTypes.object,
    locale: PropTypes.string,
    decimals: PropTypes.number,
    dateFormat: PropTypes.string,
    expandedRender: PropTypes.func,
  })).isRequired,
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  keyField: PropTypes.string,
  sortable: PropTypes.bool,
  filterable: PropTypes.bool,
  searchable: PropTypes.bool,
  pagination: PropTypes.bool,
  pageSize: PropTypes.number,
  pageSizeOptions: PropTypes.arrayOf(PropTypes.number),
  exportable: PropTypes.bool,
  columnVisibility: PropTypes.bool,
  rowActions: PropTypes.arrayOf(PropTypes.shape({
    label: PropTypes.string,
    icon: PropTypes.node,
    variant: PropTypes.string,
    onClick: PropTypes.func.isRequired,
    disabled: PropTypes.func,
  })),
  selectionMode: PropTypes.oneOf(['single', 'multiple', false]),
  onSelectionChange: PropTypes.func,
  loading: PropTypes.bool,
  emptyMessage: PropTypes.string,
  loadingMessage: PropTypes.string,
  errorMessage: PropTypes.string,
  error: PropTypes.string,
  striped: PropTypes.bool,
  hover: PropTypes.bool,
  bordered: PropTypes.bool,
  size: PropTypes.oneOf(['sm', 'md', 'lg']),
  caption: PropTypes.string,
  className: PropTypes.string,
  'aria-label': PropTypes.string,
};


export default DataTable;