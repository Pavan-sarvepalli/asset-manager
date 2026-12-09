from flask import Flask, abort, request, jsonify
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from werkzeug.security import generate_password_hash
from dotenv import load_dotenv
from datetime import datetime
from flask_login import LoginManager, login_user, logout_user, login_required, current_user, UserMixin
from werkzeug.security import check_password_hash
import json
import os
from time import sleep
import click
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from pathlib import Path
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError


load_dotenv()


def required_setting(name):
    file_path = os.getenv(f'{name}_FILE')
    value = Path(file_path).read_text().removesuffix('\n') if file_path else os.getenv(name)
    if not value:
        raise RuntimeError(f'Set {name} or {name}_FILE')
    return value


app = Flask(__name__)
CORS(app, supports_credentials=True, origins=[os.getenv('FRONTEND_URL', 'http://localhost:5173')])

app.config['SQLALCHEMY_DATABASE_URI'] = required_setting('DATABASE_URL')
db = SQLAlchemy(app)
app.config['SECRET_KEY'] = required_setting('SECRET_KEY')
app.config['SESSION_COOKIE_SECURE'] = os.getenv('SESSION_COOKIE_SECURE', 'false').lower() == 'true'
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'

login_manager = LoginManager()
login_manager.init_app(app)

@app.before_request
def require_api_session():
    if (request.path.startswith('/api/') and request.endpoint != 'login'
            and request.method != 'OPTIONS' and not current_user.is_authenticated):
        return jsonify({'error': 'Authentication required'}), 401


@app.get('/healthz')
def health():
    return {'status': 'ok'}


@app.get('/readyz')
def readiness():
    try:
        db.session.execute(text('SELECT 1'))
    except SQLAlchemyError:
        return {'status': 'unavailable'}, 503
    return {'status': 'ready'}


@login_manager.user_loader
def load_user(user_id):
    return User.query.get(int(user_id))

# ============================================================
# ASSET — the core record for each device
# ============================================================
class Asset(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    category = db.Column(db.String(50))
    serial_number = db.Column(db.String(100))
    status = db.Column(db.String(20), default='Available')  # Available, In Use, Under Repair, Retired

    # Specs
    os_type = db.Column(db.String(50))
    ram_gb = db.Column(db.Integer)
    storage_gb = db.Column(db.Integer)
    storage_type = db.Column(db.String(20))
    storage_unit = db.Column(db.String(5), default='GB')
    storage2_gb = db.Column(db.Integer)
    storage2_type = db.Column(db.String(20))
    storage2_unit = db.Column(db.String(5), default='GB')
    location = db.Column(db.String(50))

    # Current assignment
    current_user = db.Column(db.String(100))
    assigned_date = db.Column(db.DateTime)

    # Procurement & warranty
    vendor = db.Column(db.String(100))
    purchase_date = db.Column(db.Date)
    purchase_cost = db.Column(db.Numeric(10, 2))
    warranty_expiry = db.Column(db.Date)
    invoice_number = db.Column(db.String(100))

    # Relationships (one asset -> many history / maintenance / license-links)
    history = db.relationship('AssetHistory', backref='asset', cascade='all, delete-orphan')
    maintenance_logs = db.relationship('MaintenanceLog', backref='asset', cascade='all, delete-orphan')
    license_links = db.relationship('LicenseAssignment', backref='asset', cascade='all, delete-orphan')

    def to_dict(self):
        return {
            'id': self.id, 'name': self.name, 'category': self.category,
            'serial_number': self.serial_number, 'status': self.status,
            'os_type': self.os_type, 'ram_gb': self.ram_gb,
            'storage_gb': self.storage_gb, 'storage_type': self.storage_type, 'storage_unit': self.storage_unit,
            'storage2_gb': self.storage2_gb, 'storage2_type': self.storage2_type, 'storage2_unit': self.storage2_unit,
            'location': self.location,
            'current_user': self.current_user,
            'assigned_date': self.assigned_date.isoformat() if self.assigned_date else None,
            'vendor': self.vendor,
            'purchase_date': self.purchase_date.isoformat() if self.purchase_date else None,
            'purchase_cost': float(self.purchase_cost) if self.purchase_cost else None,
            'warranty_expiry': self.warranty_expiry.isoformat() if self.warranty_expiry else None,
            'invoice_number': self.invoice_number
        }

# ============================================================
# ASSET HISTORY — log of every past user assignment
# ============================================================
class AssetHistory(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    asset_id = db.Column(db.Integer, db.ForeignKey('asset.id'), nullable=False)
    user_name = db.Column(db.String(100), nullable=False)
    assigned_date = db.Column(db.DateTime, default=datetime.utcnow)
    returned_date = db.Column(db.DateTime, nullable=True)
    notes = db.Column(db.String(255))

    def to_dict(self):
        return {
            'id': self.id, 'asset_id': self.asset_id, 'user_name': self.user_name,
            'assigned_date': self.assigned_date.isoformat() if self.assigned_date else None,
            'returned_date': self.returned_date.isoformat() if self.returned_date else None,
            'notes': self.notes
        }

class HistoryOutbox(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    asset_id = db.Column(db.Integer, nullable=False)
    history = db.Column(db.JSON, nullable=True)
    delivered_at = db.Column(db.DateTime, index=True)


def history_snapshot(asset_id):
    rows = AssetHistory.query.filter_by(asset_id=asset_id).order_by(
        AssetHistory.assigned_date.desc(), AssetHistory.id.desc()
    )
    return [row.to_dict() for row in rows]


def enqueue_history(asset_id, deleted=False):
    records = None if deleted else history_snapshot(asset_id)
    db.session.add(HistoryOutbox(asset_id=asset_id, history=records))


def uses_outbox_history():
    return os.getenv('HISTORY_OUTBOX_WRITES', 'false').lower() == 'true'


def latest_history_event(asset_id):
    return HistoryOutbox.query.filter_by(asset_id=asset_id).order_by(HistoryOutbox.id.desc()).first()


def record_assignment(asset_id, previous_user, new_user, notes=None):
    now = datetime.utcnow()
    if uses_outbox_history():
        latest = latest_history_event(asset_id)
        if latest is None or latest.history is None:
            abort(503, description='Assignment history has not been backfilled')
        records = [dict(record) for record in latest.history]
        if previous_user:
            current = next((row for row in records if row['returned_date'] is None), None)
            if current:
                current['returned_date'] = now.isoformat()
        if new_user is not None:
            records.insert(0, {
                'id': max((row['id'] for row in records), default=0) + 1,
                'asset_id': asset_id,
                'user_name': new_user,
                'assigned_date': now.isoformat(),
                'returned_date': None,
                'notes': notes,
            })
        db.session.add(HistoryOutbox(asset_id=asset_id, history=records))
        return

    changed = False
    if previous_user:
        current = AssetHistory.query.filter_by(asset_id=asset_id, returned_date=None).order_by(
            AssetHistory.assigned_date.desc(), AssetHistory.id.desc()
        ).first()
        if current is not None:
            current.returned_date = now
            changed = True
    if new_user is not None:
        db.session.add(AssetHistory(asset_id=asset_id, user_name=new_user, assigned_date=now, notes=notes))
        changed = True
    if changed:
        enqueue_history(asset_id)


# ============================================================
# MAINTENANCE LOG — repair / service history per asset
# ============================================================
class MaintenanceLog(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    asset_id = db.Column(db.Integer, db.ForeignKey('asset.id'), nullable=False)
    issue_description = db.Column(db.String(255), nullable=False)
    service_date = db.Column(db.Date, default=datetime.utcnow)
    status = db.Column(db.String(20), default='Open')  # Open, In Progress, Resolved
    cost = db.Column(db.Numeric(10, 2))
    serviced_by = db.Column(db.String(100))
    notes = db.Column(db.String(255))

    def to_dict(self):
        return {
            'id': self.id, 'asset_id': self.asset_id,
            'issue_description': self.issue_description,
            'service_date': self.service_date.isoformat() if self.service_date else None,
            'status': self.status,
            'cost': float(self.cost) if self.cost else None,
            'serviced_by': self.serviced_by, 'notes': self.notes
        }

# ============================================================
# SOFTWARE LICENSE — tracked separately from hardware
# ============================================================
class SoftwareLicense(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    software_name = db.Column(db.String(100), nullable=False)
    license_key = db.Column(db.String(200))
    total_seats = db.Column(db.Integer, default=1)   # how many devices allowed
    vendor = db.Column(db.String(100))
    purchase_date = db.Column(db.Date)
    expiry_date = db.Column(db.Date)
    cost = db.Column(db.Numeric(10, 2))

    assignments = db.relationship('LicenseAssignment', backref='license', cascade='all, delete-orphan')

    def to_dict(self):
        return {
            'id': self.id, 'software_name': self.software_name,
            'license_key': self.license_key, 'total_seats': self.total_seats,
            'vendor': self.vendor,
            'purchase_date': self.purchase_date.isoformat() if self.purchase_date else None,
            'expiry_date': self.expiry_date.isoformat() if self.expiry_date else None,
            'cost': float(self.cost) if self.cost else None,
            'seats_used': len(self.assignments)
        }

# Links a license to the assets it's installed on (many-to-many via this table)
class LicenseAssignment(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    license_id = db.Column(db.Integer, db.ForeignKey('software_license.id'), nullable=False)
    asset_id = db.Column(db.Integer, db.ForeignKey('asset.id'), nullable=False)
    installed_date = db.Column(db.Date, default=datetime.utcnow)

# ============================================================
# USER — for login & role-based access
# ============================================================
class User(db.Model, UserMixin):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), default='staff')  # 'admin' or 'staff'
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def to_dict(self):
        return {'id': self.id, 'username': self.username, 'role': self.role}

# ============================================================
# AUDIT LOG — records who changed what, and when
# ============================================================
class AuditLog(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    table_name = db.Column(db.String(50), nullable=False)   # e.g. "Asset"
    record_id = db.Column(db.Integer, nullable=False)        # which row was changed
    action = db.Column(db.String(20), nullable=False)        # "created", "updated", "deleted"
    changed_by = db.Column(db.String(100))                   # username who made the change
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)
    details = db.Column(db.String(500))                      # what changed

    def to_dict(self):
        return {
            'id': self.id, 'table_name': self.table_name, 'record_id': self.record_id,
            'action': self.action, 'changed_by': self.changed_by,
            'timestamp': self.timestamp.isoformat() if self.timestamp else None,
            'details': self.details
        }

# ============================================================
@app.route('/')
def home():
    return {'message': 'Asset Manager API is running'}

    # ============================================================
# ASSET ROUTES
# ============================================================

# CREATE — add a new asset
@app.route('/api/assets', methods=['POST', 'GET'])
def create_asset():
    if request.method == 'GET':
        assets = Asset.query.all()
        return jsonify([asset.to_dict() for asset in assets])

    data = request.get_json()  # only runs for POST now

    new_asset = Asset(
        name=data.get('name'),
        category=data.get('category'),
        serial_number=data.get('serial_number'),
        status=data.get('status', 'Available'),
        os_type=data.get('os_type'),
        ram_gb=data.get('ram_gb'),
        storage_gb=data.get('storage_gb'),
        storage_type=data.get('storage_type'),
        storage_unit=data.get('storage_unit', 'GB'),
        storage2_gb=data.get('storage2_gb'),
        storage2_type=data.get('storage2_type'),
        storage2_unit=data.get('storage2_unit', 'GB'),
        location=data.get('location'),
        current_user=data.get('current_user'),
        vendor=data.get('vendor'),
        purchase_cost=data.get('purchase_cost'),
        invoice_number=data.get('invoice_number')
    )

    db.session.add(new_asset)
    if uses_outbox_history() or os.getenv('HISTORY_SERVICE_READS', 'false').lower() == 'required':
        db.session.flush()
        db.session.add(HistoryOutbox(asset_id=new_asset.id, history=[]))
    db.session.commit()

    return jsonify(new_asset.to_dict()), 201  # 201 = "created successfully"
    
# READ — get all assets
# @app.route('/api/assets', methods=['GET'])
# def get_assets():
#     assets = Asset.query.all()
#     return jsonify([asset.to_dict() for asset in assets])

# READ — get a single asset by its ID
@app.route('/api/assets/<int:asset_id>', methods=['GET'])
def get_asset(asset_id):
    asset = Asset.query.get_or_404(asset_id)
    return jsonify(asset.to_dict())
    # UPDATE — edit an existing asset
@app.route('/api/assets/<int:asset_id>', methods=['PUT'])
def update_asset(asset_id):
    asset = Asset.query.filter_by(id=asset_id).with_for_update().first_or_404()
    data = request.get_json()

    old_user = asset.current_user  # remember who had it before this update

    for field in ['name', 'category', 'serial_number', 'status', 'os_type',
                  'ram_gb', 'storage_gb', 'storage_type', 'storage_unit',
                  'storage2_gb', 'storage2_type', 'storage2_unit', 'location',
                  'current_user', 'vendor', 'purchase_cost', 'invoice_number']:
        if field in data:
            setattr(asset, field, data[field])

    if data.get('status') == 'Available':
        if old_user:
            record_assignment(asset_id, old_user, None)
        asset.current_user = None
        asset.assigned_date = None
    elif data.get('current_user') and data['current_user'] != old_user:
        record_assignment(asset_id, old_user, data['current_user'])
        asset.assigned_date = datetime.utcnow()

    db.session.commit()
    return jsonify(asset.to_dict())

# DELETE — remove an asset
@app.route('/api/assets/<int:asset_id>', methods=['DELETE'])
def delete_asset(asset_id):
    asset = Asset.query.filter_by(id=asset_id).with_for_update().first_or_404()
    db.session.delete(asset)
    enqueue_history(asset_id, deleted=True)
    db.session.commit()
    return jsonify({'message': f'Asset {asset_id} deleted successfully'})

    # ============================================================
# ASSET HISTORY ROUTES
# ============================================================

# ASSIGN — give an asset to a user (creates history record + updates asset)
@app.route('/api/assets/<int:asset_id>/assign', methods=['POST'])
def assign_asset(asset_id):
    asset = Asset.query.filter_by(id=asset_id).with_for_update().first_or_404()
    data = request.get_json()
    new_user = data.get('user_name')

    if not isinstance(new_user, str) or not new_user.strip():
        return jsonify({'error': 'user_name is required'}), 400
    record_assignment(asset_id, asset.current_user, new_user, notes=data.get('notes'))
    asset.current_user = new_user
    asset.assigned_date = datetime.utcnow()
    asset.status = 'In Use'

    db.session.commit()
    return jsonify(asset.to_dict())

# VIEW HISTORY — get the full assignment timeline for one asset
@app.route('/api/assets/<int:asset_id>/history', methods=['GET'])
def get_asset_history(asset_id):
    Asset.query.get_or_404(asset_id)
    mode = 'required' if uses_outbox_history() else os.getenv('HISTORY_SERVICE_READS', 'false').lower()
    if mode in {'true', 'required'}:
        projected = read_projected_history(asset_id)
        if projected is not None:
            return jsonify(projected)
        if mode == 'required':
            return jsonify({'error': 'Assignment history temporarily unavailable'}), 503
    return jsonify(history_snapshot(asset_id))


def read_projected_history(asset_id):
    latest = HistoryOutbox.query.with_entities(HistoryOutbox.id).filter_by(
        asset_id=asset_id
    ).order_by(HistoryOutbox.id.desc()).first()
    if latest is None:
        return None

    try:
        with urlopen(history_request(f'/internal/history/assets/{asset_id}'), timeout=2) as response:
            if response.headers.get('X-History-Event-ID') == str(latest.id):
                history = json.load(response)
                if isinstance(history, list):
                    return history
    except (OSError, HTTPException, RuntimeError, ValueError) as error:
        if isinstance(error, HTTPError):
            error.close()
        app.logger.warning('History service request failed (%s)', type(error).__name__)
    return None

# ============================================================
# MAINTENANCE LOG ROUTES
# ============================================================

# CREATE — log a new maintenance/repair record
@app.route('/api/assets/<int:asset_id>/maintenance', methods=['POST'])
def create_maintenance_log(asset_id):
    Asset.query.get_or_404(asset_id)
    data = request.get_json()

    log = MaintenanceLog(
        asset_id=asset_id,
        issue_description=data.get('issue_description'),
        service_date=data.get('service_date', datetime.utcnow().date()),
        status=data.get('status', 'Open'),
        cost=data.get('cost'),
        serviced_by=data.get('serviced_by'),
        notes=data.get('notes')
    )
    db.session.add(log)

    if log.status != 'Resolved':
        asset = Asset.query.get(asset_id)
        asset.status = 'Under Repair'

    db.session.commit()
    return jsonify(log.to_dict()), 201

# VIEW — get all maintenance records for one asset
@app.route('/api/assets/<int:asset_id>/maintenance', methods=['GET'])
def get_maintenance_logs(asset_id):
    Asset.query.get_or_404(asset_id)
    logs = MaintenanceLog.query.filter_by(asset_id=asset_id).order_by(MaintenanceLog.service_date.desc()).all()
    return jsonify([log.to_dict() for log in logs])

# UPDATE — mark a maintenance record as resolved (or edit details)
@app.route('/api/maintenance/<int:log_id>', methods=['PUT'])
def update_maintenance_log(log_id):
    log = MaintenanceLog.query.get_or_404(log_id)
    data = request.get_json()

    for field in ['issue_description', 'status', 'cost', 'serviced_by', 'notes']:
        if field in data:
            setattr(log, field, data[field])

    if data.get('status') == 'Resolved':
        asset = Asset.query.get(log.asset_id)
        asset.status = 'Available'
    elif data.get('status') in ('Open', 'In Progress'):
        asset = Asset.query.get(log.asset_id)
        asset.status = 'Under Repair'

    db.session.commit()
    return jsonify(log.to_dict())

# READ ALL — get every maintenance record across all assets
@app.route('/api/maintenance', methods=['GET'])
def get_all_maintenance_logs():
    logs = MaintenanceLog.query.order_by(MaintenanceLog.service_date.desc()).all()
    result = []
    for log in logs:
        data = log.to_dict()
        data['asset_name'] = log.asset.name  # include the asset's name for display
        result.append(data)
    return jsonify(result)

# DELETE — remove a maintenance record
@app.route('/api/maintenance/<int:log_id>', methods=['DELETE'])
def delete_maintenance_log(log_id):
    log = MaintenanceLog.query.get_or_404(log_id)
    db.session.delete(log)
    db.session.commit()
    return jsonify({'message': f'Maintenance record {log_id} deleted successfully'})

# SUMMARY — dashboard stats
@app.route('/api/dashboard-summary', methods=['GET'])
def dashboard_summary():
    total_assets = Asset.query.count()

    status_counts = {}
    for status in ['Available', 'In Use', 'Under Repair', 'Retired']:
        status_counts[status] = Asset.query.filter_by(status=status).count()

    total_licenses = SoftwareLicense.query.count()
    open_maintenance = MaintenanceLog.query.filter(MaintenanceLog.status != 'Resolved').count()

    # Warranties expiring in the next 30 days
    from datetime import timedelta
    today = datetime.utcnow().date()
    upcoming = Asset.query.filter(
        Asset.warranty_expiry.isnot(None),
        Asset.warranty_expiry >= today,
        Asset.warranty_expiry <= today + timedelta(days=30)
    ).all()

    return jsonify({
        'total_assets': total_assets,
        'status_counts': status_counts,
        'total_licenses': total_licenses,
        'open_maintenance': open_maintenance,
        'warranty_expiring_soon': [a.to_dict() for a in upcoming]
    })

    # ============================================================
# SOFTWARE LICENSE ROUTES
# ============================================================

# CREATE — add a new software license
@app.route('/api/licenses', methods=['POST'])
def create_license():
    data = request.get_json()
    license_obj = SoftwareLicense(
        software_name=data.get('software_name'),
        license_key=data.get('license_key'),
        total_seats=data.get('total_seats', 1),
        vendor=data.get('vendor'),
        purchase_date=data.get('purchase_date'),
        expiry_date=data.get('expiry_date'),
        cost=data.get('cost')
    )
    db.session.add(license_obj)
    db.session.commit()
    return jsonify(license_obj.to_dict()), 201



# READ — get all licenses
@app.route('/api/licenses', methods=['GET'])
def get_licenses():
    licenses = SoftwareLicense.query.all()
    return jsonify([lic.to_dict() for lic in licenses])

# ASSIGN — install a license on an asset (checks seat limit)
@app.route('/api/licenses/<int:license_id>/install', methods=['POST'])
def install_license(license_id):
    license_obj = SoftwareLicense.query.get_or_404(license_id)
    data = request.get_json()
    asset_id = data.get('asset_id')
    Asset.query.get_or_404(asset_id)  # confirm asset exists

    # Check seat limit before installing
    current_installs = len(license_obj.assignments)
    if current_installs >= license_obj.total_seats:
        return jsonify({'error': 'No available seats left for this license'}), 400

    link = LicenseAssignment(license_id=license_id, asset_id=asset_id)
    db.session.add(link)
    db.session.commit()
    return jsonify(license_obj.to_dict()), 201

# UPDATE — edit an existing license
@app.route('/api/licenses/<int:license_id>', methods=['PUT'])
def update_license(license_id):
    license_obj = SoftwareLicense.query.get_or_404(license_id)
    data = request.get_json()

    for field in ['software_name', 'license_key', 'total_seats', 'vendor',
                  'purchase_date', 'expiry_date', 'cost']:
        if field in data:
            setattr(license_obj, field, data[field])

    db.session.commit()
    return jsonify(license_obj.to_dict())

# VIEW — list assets currently using a license
@app.route('/api/licenses/<int:license_id>/assignments', methods=['GET'])
def get_license_assignments(license_id):
    license_obj = SoftwareLicense.query.get_or_404(license_id)
    result = []
    for link in license_obj.assignments:
        asset = Asset.query.get(link.asset_id)
        result.append({
            'assignment_id': link.id,
            'asset_id': link.asset_id,
            'asset_name': asset.name if asset else 'Unknown',
            'installed_date': link.installed_date.isoformat() if link.installed_date else None
        })
    return jsonify(result)

# UNINSTALL — remove a license from a device (also used for transfers)
@app.route('/api/licenses/assignments/<int:assignment_id>', methods=['DELETE'])
def uninstall_license(assignment_id):
    link = LicenseAssignment.query.get_or_404(assignment_id)
    db.session.delete(link)
    db.session.commit()
    return jsonify({'message': 'License removed from device'})

# ============================================================
# AUTHENTICATION ROUTES
# ============================================================

# REGISTER — create a new user account
@app.route('/api/register', methods=['POST'])
@login_required
def register():
    if current_user.role != 'admin':
        return jsonify({'error': 'Only admins can create users'}), 403

    data = request.get_json()
    username = data.get('username')
    password = data.get('password')

    if User.query.filter_by(username=username).first():
        return jsonify({'error': 'Username already exists'}), 400

    new_user = User(username=username, role=data.get('role', 'staff'))
    new_user.set_password(password)
    db.session.add(new_user)
    db.session.commit()
    return jsonify(new_user.to_dict()), 201

# LIST — get all users (admin only)
@app.route('/api/users', methods=['GET'])
@login_required
def get_users():
    if current_user.role != 'admin':
        return jsonify({'error': 'Only admins can view users'}), 403
    users = User.query.all()
    return jsonify([u.to_dict() for u in users])

# UPDATE — change a user's role (admin only)
@app.route('/api/users/<int:user_id>', methods=['PUT'])
@login_required
def update_user(user_id):
    if current_user.role != 'admin':
        return jsonify({'error': 'Only admins can edit users'}), 403

    target_user = User.query.get_or_404(user_id)
    data = request.get_json()

    if 'role' in data:
        target_user.role = data['role']

    db.session.commit()
    return jsonify(target_user.to_dict())

# DELETE — remove a user (admin only)
@app.route('/api/users/<int:user_id>', methods=['DELETE'])
@login_required
def delete_user(user_id):
    if current_user.role != 'admin':
        return jsonify({'error': 'Only admins can delete users'}), 403

    if user_id == current_user.id:
        return jsonify({'error': 'You cannot delete your own account'}), 400

    target_user = User.query.get_or_404(user_id)

    if target_user.role == 'admin':
        return jsonify({'error': 'Cannot delete an admin account directly. Change their role to Staff first.'}), 400

    db.session.delete(target_user)
    db.session.commit()
    return jsonify({'message': f'User {user_id} deleted successfully'})

# LOGIN
@app.route('/api/login', methods=['POST'])
def login():
    data = request.get_json()
    user = User.query.filter_by(username=data.get('username')).first()

    if user and check_password_hash(user.password_hash, data.get('password')):
        login_user(user)
        return jsonify(user.to_dict())

    return jsonify({'error': 'Invalid username or password'}), 401

# LOGOUT
@app.route('/api/logout', methods=['POST'])
@login_required
def logout():
    logout_user()
    return jsonify({'message': 'Logged out successfully'})

# CHECK — who's currently logged in
@app.route('/api/me', methods=['GET'])
@login_required
def me():
    return jsonify(current_user.to_dict())
    

def create_default_admin():
    """Creates a default admin account if none exists yet."""
    existing_admin = User.query.filter_by(role='admin').first()
    if not existing_admin:
        admin_username = required_setting('DEFAULT_ADMIN_USERNAME')
        admin_password = required_setting('DEFAULT_ADMIN_PASSWORD')
        admin = User(username=admin_username, role='admin')
        admin.set_password(admin_password)
        db.session.add(admin)
        db.session.commit()
        print(f'Default admin created: username="{admin_username}"')
    else:
        print('Admin account already exists, skipping default admin creation.')

@app.cli.command('backfill-history')
def backfill_history():
    enqueued = 0
    for (asset_id,) in Asset.query.with_entities(Asset.id).order_by(Asset.id).all():
        # Serialize the seed snapshot with assignment updates and deletions.
        asset = Asset.query.filter_by(id=asset_id).with_for_update().first()
        if asset is not None and not HistoryOutbox.query.filter_by(asset_id=asset_id).first():
            enqueue_history(asset_id)
            enqueued += 1
        db.session.commit()
    click.echo(f'Queued {enqueued} existing asset histories.')


def history_request(path, body=None):
    service_url = required_setting('HISTORY_SERVICE_URL').rstrip('/')
    token = required_setting('HISTORY_SERVICE_TOKEN')
    return Request(
        f'{service_url}{path}', data=body,
        headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'},
    )


def send_history_event(event):
    body = json.dumps({
        'event_id': event.id, 'asset_id': event.asset_id, 'history': event.history,
    }).encode()
    with urlopen(history_request('/internal/history/events', body), timeout=5) as response:
        if response.status != 204:
            raise RuntimeError('History service did not acknowledge the event')


def deliver_history_batch():
    events = HistoryOutbox.query.filter_by(delivered_at=None).order_by(HistoryOutbox.id).limit(100).all()
    for event in events:
        send_history_event(event)
        event.delivered_at = datetime.utcnow()
        db.session.commit()
    db.session.rollback()
    return len(events)


@app.cli.command('deliver-history')
@click.option('--watch', is_flag=True, help='Keep delivering and retry network failures.')
def deliver_history(watch):
    while True:
        try:
            count = deliver_history_batch()
        except (OSError, HTTPException, RuntimeError) as error:
            if isinstance(error, HTTPError):
                error.close()
            db.session.rollback()
            if not watch:
                raise click.ClickException(str(error)) from error
            click.echo(f'History delivery paused: {error}', err=True)
            sleep(5)
            continue
        if not watch:
            click.echo(f'Delivered {count} history events.')
            return
        if count == 0:
            sleep(2)


@app.cli.command('replay-history')
def replay_history():
    # Each event is a full snapshot. A deletion is represented by a null snapshot.
    latest_ids = db.select(db.func.max(HistoryOutbox.id)).group_by(HistoryOutbox.asset_id)
    events = HistoryOutbox.query.filter(HistoryOutbox.id.in_(latest_ids)).order_by(HistoryOutbox.id)
    count = 0
    for event in events.yield_per(100):
        try:
            send_history_event(event)
        except (OSError, HTTPException, RuntimeError) as error:
            if isinstance(error, HTTPError):
                error.close()
            raise click.ClickException(
                f'Replay stopped at event {event.id} after {count} snapshots. '
                f'Fix the service connection and rerun ({type(error).__name__}).'
            ) from error
        count += 1
    click.echo(f'Replayed {count} latest history snapshots.')


@app.cli.command('compare-history')
def compare_history():
    mismatches = []
    assets = Asset.query.with_entities(Asset.id).order_by(Asset.id).all()
    for (asset_id,) in assets:
        try:
            with urlopen(history_request(f'/internal/history/assets/{asset_id}'), timeout=5) as response:
                projected = json.load(response)
        except HTTPError as error:
            error.close()
            if error.code != 404:
                raise click.ClickException(f'History service returned HTTP {error.code}') from error
            projected = None
        if uses_outbox_history():
            event = latest_history_event(asset_id)
            expected = event.history if event is not None else None
        else:
            expected = history_snapshot(asset_id)
        if projected is None or projected != expected:
            mismatches.append(asset_id)
    pending = HistoryOutbox.query.filter_by(delivered_at=None).count()
    if mismatches or pending:
        raise click.ClickException(f'Mismatched asset IDs: {mismatches}. Pending events: {pending}.')
    click.echo(f'Compared {len(assets)} asset histories. No mismatches or pending events.')


@app.cli.command('init-db')
def init_db():
    db.create_all()
    create_default_admin()


if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        create_default_admin()
    app.run(
        host=os.getenv('FLASK_HOST', '127.0.0.1'),
        port=int(os.getenv('FLASK_PORT', 5000)),
        debug=False
    )